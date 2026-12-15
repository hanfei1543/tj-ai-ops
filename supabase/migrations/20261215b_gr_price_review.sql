-- 改价核对清单（price_review）：机器人在 IRS 做完收货单后，把「每行货要不要改价、打算怎么改」的试算结果
-- 回传网站保存，店主在收货详情页核对。第一阶段「只算不改」——这里只存、只展示，不触发任何 IRS 写入。
-- 状态：PREPARED（准备，未对线上应用）。目标 schema：tj_preview。
-- 依赖：20261215_gr_print_barcode_qty.sql 必须先应用（本迁移的 tj_gr_event_json 以其定义为底，含 print_barcode_qty）；
--       tj_gr_api 以 2026-12-15 读回的线上定义为底（含线上已有的 po_ack 能力探针），只新增两处。
-- 为什么不走 task_result：任务 verified 之后再发任何事件会被拒（GR_CALLBACK_OUT_OF_ORDER），而改价清单是在 GRN
--   核对完（verified）之后才算出来的。所以仿 po_mapping_ack 先例，新增 executor 专用动作 task_post_report。
-- 新增内容：
--   * 表 tj_gr_task_reports（task_id+kind 唯一；RLS 开启且无策略；不给 anon/authenticated/service_role 任何表权限，
--     只经 security definer RPC 读写）。
--   * tj_gr_task_post_report(jsonb)：executor 专用；仅对 verified 任务；kind 目前只认 price_review；
--     report 必须是对象、schema = tj.gr.price_review.v1、序列化后 <= 512KB；可重复提交，后一次覆盖前一次，
--     revision 递增、created_at 保留首次时间、updated_at 为最近一次。
--   * tj_gr_task_reports_json(uuid)：展示用，纯读取、不解析 report 内部（脏数据不会让详情页打不开）。
--   * tj_gr_event_json：每个任务（有报告时）多一个 price_review {revision, created_at, updated_at, size_bytes, report}；
--     没有报告的任务/收货单输出与改前逐字节相同。
--   * tj_gr_api：新增动作 task_post_report；session 的 can 新增 task_post_report（旧/新 worker 兼容探针）。
-- 不改（硬约束）：tj_gr_task_canonical / tj_gr_task_scope / tj_gr_verify_evidence / tj_gr_event_hash /
--   tj_gr_task_payload / 合并单与冻结守卫相关函数 —— 旧任务 payload / scope / payload_sha256 重算与存值 0 差异。
-- 幂等：create table if not exists / create or replace / revoke、enable RLS 可重复执行。
-- 上线顺序：① 20261215_gr_print_barcode_qty.sql ② 本迁移 ③ 部署新前端（旧前端忽略 price_review，无害）
--           ④ worker 侧再接 task_post_report（先探 session.can.task_post_report，没有=旧库，别调用）。

do $mig$
begin
  if not exists (
    select 1 from pg_catalog.pg_attribute a
    where a.attrelid = 'tj_preview.tj_gr_receipt_lines'::regclass
      and a.attname = 'print_barcode_qty' and not a.attisdropped
  ) then
    raise exception 'PRICE_REVIEW_MIGRATION_ORDER: 请先应用 20261215_gr_print_barcode_qty.sql（tj_gr_event_json 以其定义为底）';
  end if;
end
$mig$;

create table if not exists tj_preview.tj_gr_task_reports (
  task_id uuid not null references tj_preview.tj_gr_tasks(id) on delete cascade,
  kind text not null,
  report jsonb not null,
  report_sha256 text not null,
  size_bytes integer not null,
  revision integer not null default 1,
  posted_by uuid,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (task_id, kind),
  constraint tj_gr_task_reports_kind_chk check (kind ~ '^[a-z][a-z0-9_]{0,39}$'),
  constraint tj_gr_task_reports_report_obj_chk check (jsonb_typeof(report) = 'object'),
  constraint tj_gr_task_reports_size_chk check (size_bytes between 0 and 524288),
  constraint tj_gr_task_reports_revision_chk check (revision >= 1)
);

alter table tj_preview.tj_gr_task_reports enable row level security;
-- 不建任何策略；同时撤掉 schema 默认授予 anon/authenticated 的表权限（默认 ACL 会自动给）。
revoke all on table tj_preview.tj_gr_task_reports from public, anon, authenticated, service_role;

create or replace function tj_preview.tj_gr_task_reports_json(p_task_id uuid)
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $function$
  -- 展示用：{ "<kind>": {revision, created_at, updated_at, size_bytes, report} }；没有报告返回 null。
  -- 只原样搬运 jsonb，不解析 report 内部字段，不会因脏数据抛错。
  select pg_catalog.jsonb_object_agg(
    r.kind,
    pg_catalog.jsonb_build_object(
      'revision', r.revision,
      'created_at', tj_preview.tj_gr_ts_text(r.created_at),
      'updated_at', tj_preview.tj_gr_ts_text(r.updated_at),
      'size_bytes', r.size_bytes,
      'report', r.report
    )
  )
  from tj_preview.tj_gr_task_reports r
  where r.task_id = p_task_id
$function$;

create or replace function tj_preview.tj_gr_task_post_report(p_data jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  c_max_bytes constant int := 524288;
  c_schema constant text := 'tj.gr.price_review.v1';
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
     or (p_data ->> 'kind') <> 'price_review' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'kind 目前只支持 price_review',
      pg_catalog.jsonb_build_object('field', 'kind', 'allowed', pg_catalog.jsonb_build_array('price_review')));
  end if;
  v_kind := p_data ->> 'kind';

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
    perform tj_preview.tj_gr_fail('GR_STATE', '任务还没核对完成（verified），不能提交改价核对清单',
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

create or replace function tj_preview.tj_gr_event_json(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_json jsonb;
  v_roots uuid[];
begin
  v_roots := tj_preview.tj_gr_event_roots(p_event_id);

  select tj_preview.tj_gr_event_summary_json(e.id) || pg_catalog.jsonb_build_object(
    'note', e.note,
    'created_by', e.created_by,
    'created_by_name', tj_preview.tj_gr_user_display(e.created_by),
    'submitted_by', e.submitted_by,
    'submitted_by_name', tj_preview.tj_gr_user_display(e.submitted_by),
    'submitted_at', tj_preview.tj_gr_ts_text(e.submitted_at),
    'allow_exceptions', e.allow_exceptions,
    'review_note', e.review_note,
    'payload_sha256', e.payload_sha256,
    'exceptions', e.exceptions,
    'review_required', (pg_catalog.jsonb_array_length(e.exceptions) > 0
                        or e.warnings ? 'duplicate_document'),
    'lines', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', l.id,
          'line_no', l.line_no,
          'item_code', l.item_code,
          'description', l.description,
          'uom', l.uom,
          'unit_price', tj_preview.tj_gr_dec_text(l.unit_price),
          'ordered_qty', tj_preview.tj_gr_dec_text(l.ordered_qty),
          'accepted_qty', tj_preview.tj_gr_dec_text(l.accepted_qty),
          'note', l.note,
          'print_barcode_qty', l.print_barcode_qty,
          'sources', coalesce((
            select pg_catalog.jsonb_agg(
              pg_catalog.jsonb_build_object(
                'po_header_id', s.po_header_id,
                'po_number', (select h.po_id from tj_preview.tj_po_headers h where h.id = s.po_header_id),
                'po_line_id', s.po_line_id,
                'ordered_qty', tj_preview.tj_gr_dec_text(s.ordered_qty),
                'accepted_qty', tj_preview.tj_gr_dec_text(s.accepted_qty)
              ) order by s.po_header_id::text, s.po_line_id::text
            )
            from tj_preview.tj_gr_line_sources s
            where s.receipt_line_id = l.id
          ), '[]'::jsonb)
        ) order by l.line_no, l.id::text
      )
      from tj_preview.tj_gr_receipt_lines l
      where l.receipt_event_id = e.id
    ), '[]'::jsonb),
    'tasks', coalesce((
      select pg_catalog.jsonb_agg(
        tj_preview.tj_gr_task_json(t.id) || coalesce(tj_preview.tj_gr_task_reports_json(t.id), '{}'::jsonb)
        order by t.po_header_id::text)
      from tj_preview.tj_gr_tasks t
      where t.receipt_event_id = e.id
    ), '[]'::jsonb),
    'missing_mappings', case
      when pg_catalog.array_length(v_roots, 1) > 0 then
        coalesce((
          select pg_catalog.jsonb_agg(x.root order by x.root)
          from pg_catalog.unnest(v_roots) as x(root)
          where not exists (
            select 1 from tj_preview.tj_gr_po_mappings m
            where m.po_header_id = x.root and m.verified_at is not null
          )
        ), '[]'::jsonb)
      else
        coalesce((
          select pg_catalog.jsonb_agg(x.po_id)
          from pg_catalog.unnest(e.po_ids) as x(po_id)
          where not exists (
            select 1 from tj_preview.tj_gr_po_mappings m where m.po_header_id = x.po_id
          )
        ), '[]'::jsonb)
    end
  )
  into v_json
  from tj_preview.tj_gr_receipt_events e
  where e.id = p_event_id;

  return v_json;
end
$function$;

create or replace function tj_preview.tj_gr_api(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_result jsonb;
  v_uid uuid := auth.uid();
  v_roles text[];
  v_is_member boolean;
begin
  if v_uid is null then
    perform tj_preview.tj_gr_fail('GR_AUTH_REQUIRED', '需要真实登录用户（auth.uid() 为空）');
  end if;
  if p_action is null or btrim(p_action) = '' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'p_action 必填');
  end if;

  v_roles := tj_preview.tj_gr_roles();
  v_is_member := tj_preview.tj_gr_is_member();

  -- 读动作也必须 membership（definer 会绕过 RLS，不能只靠表策略）
  if p_action in ('receipt_list', 'receipt_get', 'po_get') then
    perform tj_preview.tj_gr_require_role(array['staff', 'approver', 'executor']);
  end if;

  case p_action
    when 'session' then
      v_result := pg_catalog.jsonb_build_object(
        'user_id', v_uid,
        'roles', to_jsonb(v_roles),
        'is_admin', ('admin' = any (v_roles)),
        'active', v_is_member,
        -- 实际可用动作（按真实角色计算；不依赖 UI 声明）
        'can', pg_catalog.jsonb_build_object(
          'receipt_list', v_is_member,
          'receipt_get', v_is_member,
          'receipt_save', (v_roles && array['staff','approver']),
          'receipt_submit', (v_roles && array['staff','approver']),
          'receipt_approve', (v_roles && array['approver']),
          'receipt_release', (v_roles && array['approver']),
          'mapping_set', (v_roles && array['approver']),
          'task_claim', (v_roles && array['executor']),
          'task_result', (v_roles && array['executor']),
          'task_post_report', (v_roles && array['executor']),
          'po_get', v_is_member,
          'po_save', (v_roles && array['staff','approver']),
          'po_push', (v_roles && array['staff','approver']),
          'po_mapping_ack', (v_roles && array['executor','approver']),
          'po_ack', exists (
            select 1 from pg_catalog.pg_proc p
            join pg_catalog.pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'tj_preview' and p.proname = 'tj_po_ack_ingest'
          ),
          'combine_create', (v_roles && array['staff','approver']),
          'combine_submit', (v_roles && array['staff','approver']),
          'combine_approve', (v_roles && array['approver']),
          'combine_cancel', (v_roles && array['staff','approver'])
        )
      );
    when 'receipt_list' then
      v_result := tj_preview.tj_gr_receipt_list(p_data);
    when 'receipt_get' then
      if not exists (select 1 from tj_preview.tj_gr_receipt_events where id = (p_data ->> 'id')::uuid) then
        perform tj_preview.tj_gr_fail('GR_NOT_FOUND', '收货事件不存在');
      end if;
      v_result := tj_preview.tj_gr_event_json((p_data ->> 'id')::uuid);
    when 'receipt_save' then
      v_result := tj_preview.tj_gr_receipt_save(p_data);
    when 'receipt_submit' then
      v_result := tj_preview.tj_gr_receipt_submit(p_data);
    when 'receipt_approve' then
      v_result := tj_preview.tj_gr_receipt_approve(p_data);
    when 'receipt_release' then
      v_result := tj_preview.tj_gr_receipt_release(p_data);
    when 'task_claim' then
      v_result := tj_preview.tj_gr_task_claim(p_data);
    when 'task_result' then
      v_result := tj_preview.tj_gr_task_result(p_data);
    when 'task_post_report' then
      v_result := tj_preview.tj_gr_task_post_report(p_data);
    when 'mapping_set' then
      v_result := tj_preview.tj_gr_mapping_set(p_data);
    when 'po_get' then
      if (p_data ->> 'id') is null or nullif(p_data ->> 'id','')::uuid is null then
        perform tj_preview.tj_gr_fail('GR_VALIDATION', 'po_get 需要 id');
      end if;
      v_result := tj_preview.tj_gr_po_json((p_data ->> 'id')::uuid);
      if v_result is null then
        perform tj_preview.tj_gr_fail('GR_NOT_FOUND', 'PO 不存在',
          pg_catalog.jsonb_build_object('id', p_data ->> 'id'));
      end if;
    when 'po_save' then
      v_result := tj_preview.tj_gr_po_save(p_data);
    when 'po_push' then
      v_result := tj_preview.tj_gr_po_push(p_data);
    when 'po_mapping_ack' then
      v_result := tj_preview.tj_gr_po_mapping_ack(p_data);
    when 'combine_create' then
      v_result := tj_preview.tj_gr_combine_create(p_data);
    when 'combine_submit' then
      v_result := tj_preview.tj_gr_combine_submit(p_data);
    when 'combine_approve' then
      v_result := tj_preview.tj_gr_combine_approve(p_data);
    when 'combine_cancel' then
      v_result := tj_preview.tj_gr_combine_cancel(p_data);
    else
      perform tj_preview.tj_gr_fail('GR_VALIDATION', '未知动作：' || p_action,
        pg_catalog.jsonb_build_object('action', p_action));
  end case;

  return v_result;
exception
  when others then
    -- 已是本模块的可识别 JSON 错误 → 原样抛出
    if sqlerrm like '{%' and sqlerrm like '%"code":%' then
      raise;
    end if;
    raise exception using
      errcode = 'P0001',
      message = pg_catalog.jsonb_build_object(
        'code', 'GR_DB_ERROR',
        'message', sqlerrm,
        'detail', pg_catalog.jsonb_build_object('sqlstate', sqlstate)
      )::text;
end
$function$;

-- 内部 helper / 新动作函数：只被 security definer 的 tj_gr_api / tj_gr_event_json 调用，不对任何客户端角色开放执行权限。
revoke all on function tj_preview.tj_gr_task_reports_json(uuid) from public, anon, authenticated, service_role;
revoke all on function tj_preview.tj_gr_task_post_report(jsonb) from public, anon, authenticated, service_role;
