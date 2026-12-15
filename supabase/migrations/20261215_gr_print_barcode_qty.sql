-- 收货行新增「打印 barcode 张数」（print_barcode_qty）：店员登记收货时按行填写，没填=0=不打印。
-- 状态：PREPARED（准备，未对线上应用）。目标 schema：tj_preview。基于 2026-12-15 读回的线上函数定义增量修改，
--       不是基于仓库旧迁移（仓库 20261203_* 合并单迁移在 origin/main 上缺失，线上已有）。
-- 向后兼容：
--   * 新列 not null default 0 + check 0..9999；旧行自动=0。
--   * tj_gr_receipt_save 不传该字段=0；传了就严格校验（整数 0..9999，否则 GR_VALIDATION）。
--   * receipt_get（tj_gr_event_json）每行多一个 print_barcode_qty（旧前端忽略）。
--   * GR 任务 payload 多一个独立顶层键 print_barcode，仅当本任务范围内有行 >0 时才出现；
--     不进 scope / approved_event_snapshot，不进 tj_gr_task_canonical（SQL）与
--     canonicalTaskPayloadFromPayload（JS，worker/派单器同口径）的哈希白名单 →
--     payload_sha256 / event_payload_sha256 对同一收货数据不变；旧任务没有该键=视为 0。
--   * tj_gr_task_scope / tj_gr_verify_evidence / tj_gr_task_canonical 不改：旧任务 scope 重算与存值 0 差异。
-- 幂等：重复执行结果一致（add column if not exists / create or replace / 约束按名判断）。
-- 上线顺序：先应用本迁移，再部署新前端（旧库收到新字段会被忽略=张数丢失）。

alter table tj_preview.tj_gr_receipt_lines
  add column if not exists print_barcode_qty integer not null default 0;

do $mig$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint c
    where c.conrelid = 'tj_preview.tj_gr_receipt_lines'::regclass
      and c.conname = 'tj_gr_receipt_lines_print_barcode_qty_chk'
  ) then
    alter table tj_preview.tj_gr_receipt_lines
      add constraint tj_gr_receipt_lines_print_barcode_qty_chk
      check (print_barcode_qty between 0 and 9999);
  end if;
end
$mig$;

create or replace function tj_preview.tj_gr_task_print_barcode(p_event_id uuid, p_po_header_id uuid)
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $function$
  -- 本任务（按根 PO）范围内、打印张数>0 的收货行；没有则返回 null（payload 里不出现该键）。
  -- 行范围与 tj_gr_task_scope 完全一致（同一个「来源根 = 任务 PO」判定）。
  select case when pg_catalog.count(*) = 0 then null else
    pg_catalog.jsonb_build_object(
      'schema', 'tj.gr.print_barcode.v1',
      'total', pg_catalog.sum(l.print_barcode_qty),
      'lines', pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'line_id', l.id,
          'line_no', l.line_no,
          'item_code', l.item_code,
          'print_qty', l.print_barcode_qty
        ) order by l.line_no, l.id::text
      )
    ) end
  from tj_preview.tj_gr_receipt_lines l
  where l.receipt_event_id = p_event_id
    and l.print_barcode_qty > 0
    and exists (
      select 1
      from tj_preview.tj_gr_line_sources sx
      where sx.receipt_line_id = l.id
        and tj_preview.tj_gr_po_root(sx.po_header_id) = p_po_header_id
    )
$function$;

create or replace function tj_preview.tj_gr_task_payload(p_task_id uuid, p_event_id uuid, p_po_header_id uuid, p_irs_po_no text, p_evidence_sha256 text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  e tj_preview.tj_gr_receipt_events%rowtype;
  v_po_id text;
  v_irs_invoice_no text;
  v_source_refs jsonb;
  v_print jsonb;
begin
  select * into e from tj_preview.tj_gr_receipt_events where id = p_event_id;
  if not found then
    perform tj_preview.tj_gr_fail('GR_NOT_FOUND', '收货事件不存在',
      pg_catalog.jsonb_build_object('id', p_event_id));
  end if;

  select h.po_id into v_po_id from tj_preview.tj_po_headers h where h.id = p_po_header_id;
  if not found then
    perform tj_preview.tj_gr_fail('GR_SOURCE_MISSING', '任务来源 PO 不存在',
      pg_catalog.jsonb_build_object('po_header_id', p_po_header_id));
  end if;

  v_irs_invoice_no := case
    when pg_catalog.btrim(coalesce(e.invoice_no, '')) <> '' then e.invoice_no
    when pg_catalog.btrim(coalesce(e.delivery_order_no, '')) <> '' then e.delivery_order_no
    else null
  end;

  select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'receipt_line_id', l.id,
      'line_no', l.line_no,
      'po_header_id', s.po_header_id,
      'po_id', h.po_id,
      'po_line_id', s.po_line_id,
      'item_code', l.item_code,
      'description', l.description,
      'uom', l.uom,
      'unit_price', tj_preview.tj_gr_dec_text(l.unit_price),
      'ordered_qty', tj_preview.tj_gr_dec_text(s.ordered_qty),
      'accepted_qty', tj_preview.tj_gr_dec_text(s.accepted_qty)
    ) order by l.line_no, l.id::text, s.po_line_id::text
  ), '[]'::jsonb)
  into v_source_refs
  from tj_preview.tj_gr_line_sources s
  join tj_preview.tj_gr_receipt_lines l on l.id = s.receipt_line_id
  join tj_preview.tj_po_headers h on h.id = s.po_header_id
  where s.receipt_event_id = p_event_id
    and tj_preview.tj_gr_po_root(s.po_header_id) = p_po_header_id;

  -- 打印 barcode 张数：独立顶层键，不进 scope、不进快照、不参与 payload/事件哈希；
  -- 全部为 0（没填）时整键省略 → 与改前生成的 payload 逐字节相同。
  v_print := tj_preview.tj_gr_task_print_barcode(p_event_id, p_po_header_id);

  return pg_catalog.jsonb_build_object(
    'task', pg_catalog.jsonb_build_object(
      'id', p_task_id,
      'type', 'GOODS_RECEIVE',
      'schema', 'tj.gr.v1',
      'environment', 'preview',
      'mock_only', false,
      'event_revision', e.revision,
      'po_header_id', p_po_header_id,
      'po_id', v_po_id,
      'irs_po_no', p_irs_po_no
    ),
    'mapping', pg_catalog.jsonb_build_object(
      'po_header_id', p_po_header_id,
      'po_id', v_po_id,
      'irs_po_no', p_irs_po_no,
      'irs_invoice_no', v_irs_invoice_no,
      'evidence_sha256', p_evidence_sha256
    ),
    'event_payload_sha256', tj_preview.tj_gr_event_hash(p_event_id),
    'approved_event_snapshot', tj_preview.tj_gr_event_snapshot_json(p_event_id),
    'scope', pg_catalog.jsonb_build_object(
      'po_header_id', p_po_header_id,
      'po_id', v_po_id,
      'lines', tj_preview.tj_gr_task_scope(p_event_id, p_po_header_id)
    ),
    'source_refs', v_source_refs
  ) || case
    when v_print is null then '{}'::jsonb
    else pg_catalog.jsonb_build_object('print_barcode', v_print)
  end;
end
$function$;

create or replace function tj_preview.tj_gr_receipt_save(p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid;
  v_id uuid;
  v_rev_in int;
  v_rev int;
  v_po_ids uuid[];
  v_existing tj_preview.tj_gr_receipt_events%rowtype;
  v_found boolean := false;
  v_supplier_code text;
  v_supplier_name text;
  v_receive_date date;
  v_invoice_date date;
  v_lines jsonb := '[]'::jsonb;
  v_srcs jsonb := '[]'::jsonb;
  v_line jsonb;
  v_src jsonb;
  v_i int := 0;
  v_j int;
  v_item_code text;
  v_uom text;
  v_desc text;
  v_note text;
  v_price numeric;
  v_ordered numeric;
  v_accepted numeric;
  v_print_raw text;
  v_print int;
  v_alloc_sum numeric;
  v_order_sum numeric;
  v_po_line record;
  v_line_id uuid;
  v_seen_line_ids uuid[] := '{}';
  v_seen_pl_ids uuid[] := '{}';
  v_warn text[] := '{}';
  v_exc jsonb := '[]'::jsonb;
  v_event_no text;
  v_check jsonb;
begin
  v_uid := tj_preview.tj_gr_require_role(array['staff','approver']);

  if p_data is null or pg_catalog.jsonb_typeof(p_data) <> 'object' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'p_data 必须是对象');
  end if;
  if (p_data ->> 'id') is null or (p_data ->> 'id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'id 必须是稳定 uuid', pg_catalog.jsonb_build_object('field','id'));
  end if;
  v_id := (p_data ->> 'id')::uuid;
  v_rev_in := coalesce((p_data ->> 'revision')::int, -1);
  if v_rev_in < 0 then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'revision 必须是 >=0 的整数', pg_catalog.jsonb_build_object('field','revision'));
  end if;

  select * into v_existing from tj_preview.tj_gr_receipt_events where id = v_id for update;
  v_found := found;

  if v_found then
    if v_existing.status not in ('draft','needs_review') then
      perform tj_preview.tj_gr_fail('GR_STATE',
        pg_catalog.format('事件 %s 当前状态 %s 不允许修改', v_existing.event_no, v_existing.status),
        pg_catalog.jsonb_build_object('status', v_existing.status));
    end if;
    if v_existing.revision <> v_rev_in then
      perform tj_preview.tj_gr_fail('GR_REVISION_CONFLICT',
        pg_catalog.format('修订号不匹配（库中 %s，提交 %s）：可能已被他人修改，请刷新', v_existing.revision, v_rev_in),
        pg_catalog.jsonb_build_object('expected', v_existing.revision, 'actual', v_rev_in));
    end if;
    if v_existing.created_by <> v_uid then
      perform tj_preview.tj_gr_fail('GR_FORBIDDEN', '只有创建人可以修改该收货事件');
    end if;
    -- 已释放（甚至已建任务）的事件绝不能再改行/来源：任务 payload 哈希绑定了当时的
    -- 行与来源，事后重写会导致证据比对与 IRS 实际内容永久不一致。
    if v_existing.released_at is not null
       or exists (select 1 from tj_preview.tj_gr_tasks t where t.receipt_event_id = v_id) then
      perform tj_preview.tj_gr_fail('GR_STATE',
        '事件已释放出任务，不能再编辑（需要更正请作废并按新事件重新收货）',
        pg_catalog.jsonb_build_object('status', v_existing.status));
    end if;
    v_rev := v_existing.revision + 1;
    v_event_no := v_existing.event_no;
  else
    if v_rev_in <> 0 then
      perform tj_preview.tj_gr_fail('GR_REVISION_CONFLICT', '首次保存 revision 必须为 0',
        pg_catalog.jsonb_build_object('expected', 0, 'actual', v_rev_in));
    end if;
    v_rev := 0;
    v_event_no := 'GR-' || pg_catalog.to_char(now() at time zone 'UTC', 'YYYYMMDD') || '-'
                  || pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8);
  end if;

  -- po_ids
  if pg_catalog.jsonb_typeof(p_data -> 'po_ids') <> 'array'
     or pg_catalog.jsonb_array_length(p_data -> 'po_ids') = 0 then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'po_ids 至少一张来源 PO', pg_catalog.jsonb_build_object('field','po_ids'));
  end if;
  select pg_catalog.array_agg(value::uuid) into v_po_ids
  from pg_catalog.jsonb_array_elements_text(p_data -> 'po_ids') as v(value);
  if pg_catalog.array_length(v_po_ids, 1) <> pg_catalog.jsonb_array_length(p_data -> 'po_ids')
     or pg_catalog.array_length(v_po_ids, 1) <> (select pg_catalog.count(distinct x) from pg_catalog.unnest(v_po_ids) x) then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'po_ids 含非法或重复 uuid', pg_catalog.jsonb_build_object('field','po_ids'));
  end if;

  select pg_catalog.count(*), pg_catalog.min(h.supplier_code), pg_catalog.min(h.supplier_name)
    into v_j, v_supplier_code, v_supplier_name
  from tj_preview.tj_po_headers h
  where h.id = any (v_po_ids);

  if v_j <> pg_catalog.array_length(v_po_ids, 1) then
    perform tj_preview.tj_gr_fail('GR_NOT_FOUND', 'po_ids 含不存在的来源 PO', pg_catalog.jsonb_build_object('po_ids', to_jsonb(v_po_ids)));
  end if;
  if (select pg_catalog.count(distinct h.supplier_code) from tj_preview.tj_po_headers h where h.id = any (v_po_ids)) > 1 then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', '同一收货事件只能对应同一供应商');
  end if;

  -- 每个 po_id 都必须是原始 standard PO 且处于可收货状态（B7：不信客户端）
  if exists (
    select 1 from tj_preview.tj_po_headers h
    where h.id = any (v_po_ids)
      and (h.po_type is distinct from 'standard' or h.status not in ('confirmed','exported','combined'))
  ) then
    perform tj_preview.tj_gr_fail('GR_SOURCE_MISMATCH',
      'po_ids 含非 standard 或不可收货状态的 PO（合并单合成行/推送中/草稿/已取消一律拒绝）',
      pg_catalog.jsonb_build_object('po_ids', to_jsonb(v_po_ids)));
  end if;

  if (p_data ->> 'receive_date') is null or (p_data ->> 'receive_date') !~ '^\d{4}-\d{2}-\d{2}$' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'receive_date 必须是显式 yyyy-MM-dd（不猜日期）',
      pg_catalog.jsonb_build_object('field','receive_date'));
  end if;
  v_receive_date := (p_data ->> 'receive_date')::date;

  if (p_data ->> 'invoice_date') is not null and p_data ->> 'invoice_date' <> '' then
    if (p_data ->> 'invoice_date') !~ '^\d{4}-\d{2}-\d{2}$' then
      perform tj_preview.tj_gr_fail('GR_VALIDATION', 'invoice_date 只能是 yyyy-MM-dd 或 null（不猜）',
        pg_catalog.jsonb_build_object('field','invoice_date'));
    end if;
    v_invoice_date := (p_data ->> 'invoice_date')::date;
  end if;

  -- lines
  if pg_catalog.jsonb_typeof(p_data -> 'lines') <> 'array'
     or pg_catalog.jsonb_array_length(p_data -> 'lines') = 0 then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'lines 至少一行', pg_catalog.jsonb_build_object('field','lines'));
  end if;

  for v_line in select value from pg_catalog.jsonb_array_elements(p_data -> 'lines') loop
    v_i := v_i + 1;
    if pg_catalog.jsonb_typeof(v_line -> 'id') <> 'string' then
      perform tj_preview.tj_gr_fail('GR_VALIDATION', pg_catalog.format('lines[%s].id 必须是 uuid', v_i - 1));
    end if;
    v_line_id := (v_line ->> 'id')::uuid;

    -- 只检查本次请求内的重复（持久行会在写入前整体重写，不能用库内存在性判断）
    if v_line_id = any (v_seen_line_ids) then
      perform tj_preview.tj_gr_fail('GR_VALIDATION', 'line id 重复：' || v_line_id::text);
    end if;
    v_seen_line_ids := v_seen_line_ids || v_line_id;

    if (v_line ->> 'line_no') is null or (v_line ->> 'line_no') !~ '^[0-9]+$' then
      perform tj_preview.tj_gr_fail('GR_VALIDATION', 'line_no 必须是正整数');
    end if;
    if v_line ->> 'item_code' is null or btrim(v_line ->> 'item_code') = '' then
      perform tj_preview.tj_gr_fail('GR_VALIDATION', 'item_code 必填');
    end if;
    v_item_code := v_line ->> 'item_code';   -- 文本原样：不 trim、不改大小写
    v_uom := v_line ->> 'uom';
    v_desc := v_line ->> 'description';
    v_note := v_line ->> 'note';
    v_price := tj_preview.tj_gr_dec(v_line -> 'unit_price', 'unit_price');
    v_ordered := tj_preview.tj_gr_dec(v_line -> 'ordered_qty', 'ordered_qty');
    v_accepted := tj_preview.tj_gr_dec(v_line -> 'accepted_qty', 'accepted_qty');

    -- 打印 barcode 张数（可选）：缺省/null/空串 = 0（不打印，旧前端不传也照常）；
    -- 只接受 0..9999 的整数（JSON 数字或纯数字文本），其余一律拒绝，不猜不截断。
    v_print_raw := case pg_catalog.jsonb_typeof(v_line -> 'print_barcode_qty')
      when 'number' then v_line ->> 'print_barcode_qty'
      when 'string' then pg_catalog.btrim(v_line ->> 'print_barcode_qty')
      else null
    end;
    if coalesce(pg_catalog.jsonb_typeof(v_line -> 'print_barcode_qty'), 'null') not in ('number', 'string', 'null') then
      perform tj_preview.tj_gr_fail('GR_VALIDATION',
        pg_catalog.format('第 %s 行 打印 barcode 张数必须是 0-9999 的整数', v_i),
        pg_catalog.jsonb_build_object('field', 'print_barcode_qty', 'line', v_i));
    end if;
    if v_print_raw is null or v_print_raw = '' then
      v_print := 0;
    elsif v_print_raw ~ '^[0-9]{1,9}$' and v_print_raw::int <= 9999 then
      v_print := v_print_raw::int;
    else
      perform tj_preview.tj_gr_fail('GR_VALIDATION',
        pg_catalog.format('第 %s 行 打印 barcode 张数必须是 0-9999 的整数', v_i),
        pg_catalog.jsonb_build_object('field', 'print_barcode_qty', 'line', v_i, 'value', v_print_raw));
    end if;

    if pg_catalog.jsonb_typeof(v_line -> 'source_allocations') <> 'array' then
      perform tj_preview.tj_gr_fail('GR_VALIDATION', 'source_allocations 必须是数组（空数组=额外行，需审批确认）');
    end if;

    v_j := 0;
    v_alloc_sum := 0;
    v_order_sum := 0;
    for v_src in select value from pg_catalog.jsonb_array_elements(v_line -> 'source_allocations') loop
      v_j := v_j + 1;

      select l.id, l.po_header_id, l.item_code, l.uom, l.unit_price,
             coalesce(l.original_qty, l.qty) as ordered,
             h.po_type, h.status as po_status, h.po_id
        into v_po_line
      from tj_preview.tj_po_lines l
      join tj_preview.tj_po_headers h on h.id = l.po_header_id
      where l.id = (v_src ->> 'po_line_id')::uuid;

      if not found then
        perform tj_preview.tj_gr_fail('GR_NOT_FOUND', '来源 PO 明细不存在（禁止静默跳过）',
          pg_catalog.jsonb_build_object('po_line_id', v_src ->> 'po_line_id'));
      end if;

      if v_po_line.po_type is distinct from 'standard' then
        perform tj_preview.tj_gr_fail('GR_SOURCE_MISMATCH',
          '收货来源必须是原始 standard PO 明细行（合并单合成行不能直接做余额）',
          pg_catalog.jsonb_build_object('po_line_id', v_po_line.id, 'po_type', v_po_line.po_type));
      end if;
      if v_po_line.po_status not in ('confirmed','exported','combined') then
        perform tj_preview.tj_gr_fail('GR_STATE',
          pg_catalog.format('来源 PO 状态 %s 不能收货（pending_push/combining/draft/cancelled 拒绝）', v_po_line.po_status),
          pg_catalog.jsonb_build_object('po_line_id', v_po_line.id, 'status', v_po_line.po_status));
      end if;

      if v_po_line.po_header_id::text <> (v_src ->> 'po_header_id') then
        perform tj_preview.tj_gr_fail('GR_SOURCE_MISMATCH', '来源明细不属于该 PO',
          pg_catalog.jsonb_build_object('po_line_id', v_src ->> 'po_line_id'));
      end if;
      if not (v_po_line.po_header_id = any (v_po_ids)) then
        perform tj_preview.tj_gr_fail('GR_SOURCE_MISMATCH', '来源 PO 不在 po_ids 内');
      end if;
      if v_po_line.id = any (v_seen_pl_ids) then
        perform tj_preview.tj_gr_fail('GR_VALIDATION', '同一来源明细行重复分配（同一事件内只能出现一次）',
          pg_catalog.jsonb_build_object('po_line_id', v_po_line.id));
      end if;
      v_seen_pl_ids := v_seen_pl_ids || v_po_line.id;

      -- 多来源共享商品：item / UOM / 单价必须严格对应（文本精确 + 十进制相等）
      if v_po_line.item_code <> v_item_code then
        perform tj_preview.tj_gr_fail('GR_SOURCE_MISMATCH',
          pg_catalog.format('item_code 与来源行不一致（来源 %s，本行 %s）', v_po_line.item_code, v_item_code));
      end if;
      if coalesce(v_po_line.uom, '') <> coalesce(v_uom, '') then
        perform tj_preview.tj_gr_fail('GR_SOURCE_MISMATCH',
          pg_catalog.format('uom 与来源行不一致（来源 %s，本行 %s）', coalesce(v_po_line.uom,''), coalesce(v_uom,'')));
      end if;
      if v_po_line.unit_price <> v_price then
        perform tj_preview.tj_gr_fail('GR_SOURCE_MISMATCH',
          pg_catalog.format('unit_price 与来源行不一致（来源 %s，本行 %s）',
            tj_preview.tj_gr_dec_text(v_po_line.unit_price), tj_preview.tj_gr_dec_text(v_price)));
      end if;

      v_order_sum := v_order_sum + v_po_line.ordered;
      v_alloc_sum := v_alloc_sum + tj_preview.tj_gr_dec(v_src -> 'accepted_qty', 'source.accepted_qty');

      v_srcs := v_srcs || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'receipt_event_id', v_id,
        'receipt_line_id', v_line_id,
        'po_header_id', v_po_line.po_header_id,
        'po_line_id', v_po_line.id,
        'ordered_qty', v_po_line.ordered,
        'accepted_qty', tj_preview.tj_gr_dec(v_src -> 'accepted_qty', 'source.accepted_qty')
      ));
    end loop;

    if v_j > 0 and v_alloc_sum <> v_accepted then
      perform tj_preview.tj_gr_fail('GR_QTY_MISMATCH',
        pg_catalog.format('accepted_qty=%s 与来源分配合计=%s 不一致',
          tj_preview.tj_gr_dec_text(v_accepted), tj_preview.tj_gr_dec_text(v_alloc_sum)),
        pg_catalog.jsonb_build_object('field','accepted_qty'));
    end if;

    if v_j > 0 and v_ordered <> v_order_sum then
      perform tj_preview.tj_gr_fail('GR_QTY_MISMATCH',
        pg_catalog.format('ordered_qty=%s 与来源订购合计=%s 不一致（不得自造订购量）',
          tj_preview.tj_gr_dec_text(v_ordered), tj_preview.tj_gr_dec_text(v_order_sum)),
        pg_catalog.jsonb_build_object('field','ordered_qty'));
    end if;

    v_lines := v_lines || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'id', v_line_id,
      'receipt_event_id', v_id,
      'line_no', (v_line ->> 'line_no')::int,
      'item_code', v_item_code,
      'description', v_desc,
      'uom', v_uom,
      'unit_price', v_price,
      'ordered_qty', v_ordered,
      'accepted_qty', v_accepted,
      'note', v_note,
      'print_barcode_qty', v_print
    ));
  end loop;

  -- 写 header（CAS 已由上面的锁+revision 校验保证）
  if v_found then
    update tj_preview.tj_gr_receipt_events set
      revision = v_rev,
      po_ids = v_po_ids,
      supplier_code = v_supplier_code,
      supplier_name = v_supplier_name,
      invoice_no = p_data ->> 'invoice_no',
      delivery_order_no = p_data ->> 'delivery_order_no',
      receive_date = v_receive_date,
      invoice_date = v_invoice_date,
      checked_by = p_data ->> 'checked_by',
      note = p_data ->> 'note',
      payload_sha256 = null,
      updated_at = now()
    where id = v_id;
  else
    insert into tj_preview.tj_gr_receipt_events (
      id, event_no, revision, status, supplier_code, supplier_name, po_ids,
      invoice_no, delivery_order_no, receive_date, invoice_date, checked_by, note, created_by
    ) values (
      v_id, v_event_no, 0, 'draft', v_supplier_code, v_supplier_name, v_po_ids,
      p_data ->> 'invoice_no', p_data ->> 'delivery_order_no', v_receive_date,
      v_invoice_date, p_data ->> 'checked_by', p_data ->> 'note', v_uid
    );
  end if;

  -- 重写行/来源（未批准事件；行 id 由客户端稳定提供）
  delete from tj_preview.tj_gr_receipt_lines where receipt_event_id = v_id;
  insert into tj_preview.tj_gr_receipt_lines
    (id, receipt_event_id, line_no, item_code, description, uom, unit_price, ordered_qty, accepted_qty, note,
     print_barcode_qty)
  select x.id, x.receipt_event_id, x.line_no, x.item_code, x.description, x.uom,
         x.unit_price, x.ordered_qty, x.accepted_qty, x.note, x.print_barcode_qty
  from pg_catalog.jsonb_to_recordset(v_lines) as x(
    id uuid, receipt_event_id uuid, line_no int, item_code text, description text,
    uom text, unit_price numeric, ordered_qty numeric, accepted_qty numeric, note text,
    print_barcode_qty int);

  insert into tj_preview.tj_gr_line_sources
    (receipt_event_id, receipt_line_id, po_header_id, po_line_id, ordered_qty, accepted_qty)
  select x.receipt_event_id, x.receipt_line_id, x.po_header_id, x.po_line_id, x.ordered_qty, x.accepted_qty
  from pg_catalog.jsonb_to_recordset(v_srcs) as x(
    receipt_event_id uuid, receipt_line_id uuid, po_header_id uuid, po_line_id uuid,
    ordered_qty numeric, accepted_qty numeric);

  -- 检查（warnings/exceptions 存档；保存阶段不因超收/额外行拒绝，审批时必须显式确认）
  v_check := tj_preview.tj_gr_event_check(v_id);

  update tj_preview.tj_gr_receipt_events
     set warnings = (v_check -> 'warnings'),
         exceptions = (v_check -> 'exceptions'),
         updated_at = now()
   where id = v_id;

  -- 事件 payload 哈希覆盖供商/单据/日期/全部行与来源
  update tj_preview.tj_gr_receipt_events
     set payload_sha256 = tj_preview.tj_gr_event_hash(v_id)
   where id = v_id;

  insert into tj_preview.tj_gr_audit(actor, action, entity, entity_id, detail)
  values (v_uid, 'receipt_save', 'receipt_event', v_id::text,
          pg_catalog.jsonb_build_object('revision', v_rev, 'lines', pg_catalog.jsonb_array_length(v_lines)));

  return tj_preview.tj_gr_event_json(v_id);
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
      select pg_catalog.jsonb_agg(tj_preview.tj_gr_task_json(t.id) order by t.po_header_id::text)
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

-- 内部 helper：与 tj_gr_task_scope 一致，不对 PUBLIC/anon/authenticated/service_role 开放执行权限
-- （只被 SECURITY DEFINER 的 tj_gr_task_payload 调用）。
revoke all on function tj_preview.tj_gr_task_print_barcode(uuid, uuid)
  from public, anon, authenticated, service_role;
