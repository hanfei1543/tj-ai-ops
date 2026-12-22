-- 打印结果回传网站：task_post_report 多认一种 kind = print_result（schema tj.gr.print_result.v1），
-- 收货列表摘要多一个 robot {irs_po_no, irs_grn_no, verified_at, print{grn,barcode}}，店里可直接看机器人开过的收货单。
-- 依赖：20261215b_gr_price_review.sql。以 2026-12-22 读回的线上定义为底，只改下面两个函数，不改表、不改任何哈希/任务内容。
-- 详情页不用另改：tj_gr_event_json 本来就把每种 kind 的报告并进任务。
-- 幂等：create or replace。

CREATE OR REPLACE FUNCTION tj_preview.tj_gr_event_summary_json(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select pg_catalog.jsonb_build_object(
    'id', e.id,
    'event_no', e.event_no,
    'revision', e.revision,
    'status', e.status,
    'supplier_code', e.supplier_code,
    'supplier_name', e.supplier_name,
    'po_ids', to_jsonb(e.po_ids),
    'po_numbers', coalesce((
      select pg_catalog.jsonb_agg(h.po_id order by h.po_id)
      from tj_preview.tj_po_headers h
      where h.id = any (e.po_ids)
    ), '[]'::jsonb),
    'invoice_no', e.invoice_no,
    'delivery_order_no', e.delivery_order_no,
    'receive_date', tj_preview.tj_gr_date_text(e.receive_date),
    'invoice_date', tj_preview.tj_gr_date_text(e.invoice_date),
    'checked_by', e.checked_by,
    'approved_by', e.approved_by,
    'approved_by_name', tj_preview.tj_gr_user_display(e.approved_by),
    'approved_at', tj_preview.tj_gr_ts_text(e.approved_at),
    'released_at', tj_preview.tj_gr_ts_text(e.released_at),
    'irs_grn_no', (
      select t.irs_grn_no
      from tj_preview.tj_gr_tasks t
      where t.receipt_event_id = e.id and t.irs_grn_no is not null
      order by t.created_at desc
      limit 1
    ),
    'robot', (
      -- 列表用：已录进 IRS 并核对过的那次任务 + 打印结果摘要。只原样搬字段、不解析，脏数据不会报错。
      select pg_catalog.jsonb_build_object(
        'irs_po_no', t.irs_po_no,
        'irs_grn_no', t.irs_grn_no,
        'verified_at', tj_preview.tj_gr_ts_text(t.verified_at),
        'print', (
          select pg_catalog.jsonb_build_object('grn', r.report -> 'grn', 'barcode', r.report -> 'barcode')
          from tj_preview.tj_gr_task_reports r
          where r.task_id = t.id and r.kind = 'print_result'
        )
      )
      from tj_preview.tj_gr_tasks t
      where t.receipt_event_id = e.id and t.status = 'verified' and t.irs_grn_no is not null
      order by t.created_at desc
      limit 1
    ),
    'warnings', e.warnings,
    'exception_count', pg_catalog.jsonb_array_length(e.exceptions),
    'created_at', tj_preview.tj_gr_ts_text(e.created_at),
    'updated_at', tj_preview.tj_gr_ts_text(e.updated_at)
  )
  from tj_preview.tj_gr_receipt_events e
  where e.id = p_event_id
$function$;

CREATE OR REPLACE FUNCTION tj_preview.tj_gr_task_post_report(p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c_max_bytes constant int := 524288;
  c_schema text;
  v_uid uuid;
  v_task uuid;
  v_kind text;
  v_report jsonb;
  v_size int;
  v_sha text;
  t tj_preview.tj_gr_tasks%rowtype;
  v_row tj_preview.tj_gr_task_reports%rowtype;
begin
  v_uid := tj_preview.tj_gr_require_role(array['executor']);

  if p_data is null or pg_catalog.jsonb_typeof(p_data) <> 'object' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'p_data 必须是对象');
  end if;

  if pg_catalog.jsonb_typeof(p_data -> 'task_id') is distinct from 'string'
     or (p_data ->> 'task_id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'task_id 必须是 uuid',
      pg_catalog.jsonb_build_object('field', 'task_id'));
  end if;
  v_task := (p_data ->> 'task_id')::uuid;

  if pg_catalog.jsonb_typeof(p_data -> 'kind') is distinct from 'string'
     or (p_data ->> 'kind') not in ('price_review', 'print_result') then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'kind 只支持 price_review / print_result',
      pg_catalog.jsonb_build_object('field', 'kind', 'allowed', pg_catalog.jsonb_build_array('price_review', 'print_result')));
  end if;
  v_kind := p_data ->> 'kind';
  c_schema := 'tj.gr.' || v_kind || '.v1';

  v_report := p_data -> 'report';
  if pg_catalog.jsonb_typeof(v_report) is distinct from 'object' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'report 必须是对象',
      pg_catalog.jsonb_build_object('field', 'report'));
  end if;
  -- 宽松校验：只看信封（schema / 可选 task_id / 大小），不把清单内部字段写死成强约束。
  if (v_report ->> 'schema') is distinct from c_schema then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'report.schema 必须是 ' || c_schema,
      pg_catalog.jsonb_build_object('field', 'report.schema', 'expected', c_schema));
  end if;
  if pg_catalog.jsonb_typeof(v_report -> 'task_id') = 'string'
     and pg_catalog.lower(v_report ->> 'task_id') <> pg_catalog.lower(v_task::text) then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'report.task_id 与 task_id 不一致',
      pg_catalog.jsonb_build_object('field', 'report.task_id'));
  end if;
  v_size := pg_catalog.octet_length(v_report::text);
  if v_size > c_max_bytes then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'report 太大（上限 512KB）',
      pg_catalog.jsonb_build_object('field', 'report', 'max_bytes', c_max_bytes, 'size_bytes', v_size));
  end if;

  select * into t from tj_preview.tj_gr_tasks where id = v_task;
  if not found then
    perform tj_preview.tj_gr_fail('GR_NOT_FOUND', '任务不存在', pg_catalog.jsonb_build_object('task_id', v_task));
  end if;
  if t.status <> 'verified' then
    perform tj_preview.tj_gr_fail('GR_STATE', '任务还没核对完成（verified），不能提交报告',
      pg_catalog.jsonb_build_object('task_id', v_task, 'status', t.status));
  end if;

  v_sha := tj_preview.tj_gr_sha256(v_report::text);

  insert into tj_preview.tj_gr_task_reports as r
    (task_id, kind, report, report_sha256, size_bytes, revision, posted_by)
  values (v_task, v_kind, v_report, v_sha, v_size, 1, v_uid)
  on conflict (task_id, kind) do update
    set report = excluded.report,
        report_sha256 = excluded.report_sha256,
        size_bytes = excluded.size_bytes,
        revision = r.revision + 1,
        posted_by = excluded.posted_by,
        updated_at = pg_catalog.clock_timestamp()
  returning * into v_row;

  insert into tj_preview.tj_gr_audit(actor, action, entity, entity_id, detail)
  values (v_uid, 'task_post_report', 'gr_task', v_task::text,
          pg_catalog.jsonb_build_object('kind', v_kind, 'revision', v_row.revision,
            'size_bytes', v_size, 'report_sha256', v_sha));

  return pg_catalog.jsonb_build_object(
    'task_id', v_row.task_id,
    'kind', v_row.kind,
    'revision', v_row.revision,
    'replaced', v_row.revision > 1,
    'size_bytes', v_row.size_bytes,
    'report_sha256', v_row.report_sha256,
    'created_at', tj_preview.tj_gr_ts_text(v_row.created_at),
    'updated_at', tj_preview.tj_gr_ts_text(v_row.updated_at)
  );
end
$function$;
