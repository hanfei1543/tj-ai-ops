-- =============================================================================
-- 2026-12-03 草案：合并单（po_type=combined）在 IRS 只录一张 PO、只做一张 GRN
-- 目标 schema：tj_preview（线上真实函数以 pg_get_functiondef 读回为底稿）
-- 状态：DRAFT —— 未执行、未下发。应用前先跑 04_precheck.sql 只读核对。
--
-- 设计（方案 B：收货仍绑来源行，release 统一「归并到合并单根」）：
--   * 收货事件、行来源、余额校验保持原样（来源必须 standard；合并单合成行不做余额）。
--   * release / 映射 / GR 任务 / po_push 一律按「根 PO」= 已批准冻结的合并单（若有）计算；
--     没有合并归属的 PO，根就是自己（旧行为完全不变）。
--   * 同一根只产 1 个 po_push、1 个 GR 任务；任务 scope 含该根下全部收货行与全部来源行。
--   * 来源单不再需要各自的 IRS 映射；映射只记在合并单上，读取时按根解析。
--
-- 依赖既有函数：tj_gr_fail / tj_gr_dec_text / tj_gr_event_* / tj_gr_task_* / tj_gr_sha256
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0) 幂等约束：同一 PO 同时只能有一条「未取消」的 po_push；新增 superseded 状态
--    （用于把已 dispatched 但因合并被废弃的来源单推送留痕，不删除历史证据）
-- -----------------------------------------------------------------------------
alter table tj_preview.tj_gr_outbox
  drop constraint if exists tj_gr_outbox_status_check;

alter table tj_preview.tj_gr_outbox
  add constraint tj_gr_outbox_status_check
  check (status = any (array['pending','dispatched','mock_dispatched','cancelled','failed','superseded']::text[]));

create unique index if not exists uq_tj_gr_outbox_po_push_active
  on tj_preview.tj_gr_outbox (po_header_id)
  where kind = 'po_push' and status in ('pending','dispatched');

-- -----------------------------------------------------------------------------
-- 1) 根解析：来源单 -> 已批准冻结的合并单；非来源单 -> 自己
--    fail closed：多张合并单同时引用同一来源、或合并单未批准冻结 -> 抛错，绝不猜
-- -----------------------------------------------------------------------------
create or replace function tj_preview.tj_gr_po_root(p_header_id uuid)
 returns uuid
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare
  h tj_preview.tj_po_headers%rowtype;
  o tj_preview.tj_po_headers%rowtype;
  v_n int;
  v_owner uuid;
begin
  if p_header_id is null then
    perform tj_preview.tj_gr_fail('GR_SOURCE_MISSING', '来源 PO 为空');
  end if;

  select * into h from tj_preview.tj_po_headers where id = p_header_id;
  if not found then
    perform tj_preview.tj_gr_fail('GR_SOURCE_MISSING', '来源 PO 不存在（禁止静默跳过）',
      pg_catalog.jsonb_build_object('po_header_id', p_header_id));
  end if;

  if coalesce(h.po_type, 'standard') = 'combined' then
    return h.id;
  end if;
  if coalesce(h.po_type, 'standard') <> 'standard' then
    perform tj_preview.tj_gr_fail('GR_SOURCE_MISMATCH',
      pg_catalog.format('未知 po_type=%s，无法确定 IRS 单据归属', h.po_type),
      pg_catalog.jsonb_build_object('po_header_id', p_header_id));
  end if;

  -- 只认「已批准冻结」的合并单；草稿/审批中合并单的来源单状态是 combining，
  -- 收货 event_check 本来就会拒绝，这里返回自己，避免展示/触发器因草稿合并单报错。
  select pg_catalog.count(*), pg_catalog.min(x.id::text)::uuid
    into v_n, v_owner
    from tj_preview.tj_po_headers x
   where x.po_type = 'combined'
     and x.status = 'confirmed'
     and coalesce(x.frozen, false)
     and x.approved_at is not null
     and x.source_sha256 is not null
     and h.po_id is not null
     and h.po_id = any (coalesce(x.source_po_ids, '{}'::text[]));

  if v_n = 0 then
    return h.id;
  end if;
  if v_n > 1 then
    perform tj_preview.tj_gr_fail('GR_STATE',
      pg_catalog.format('来源单 %s 同时被 %s 张合并单引用，无法确定 IRS 单据', h.po_id, v_n),
      pg_catalog.jsonb_build_object('po_id', h.po_id));
  end if;

  select * into o from tj_preview.tj_po_headers where id = v_owner;
  if o.status <> 'confirmed' or not coalesce(o.frozen, false)
     or o.approved_at is null or o.source_sha256 is null then
    perform tj_preview.tj_gr_fail('GR_STATE',
      pg_catalog.format('合并单 %s 尚未批准冻结，不能作为 IRS 录入对象', o.po_id),
      pg_catalog.jsonb_build_object('combined_po_id', o.po_id, 'status', o.status));
  end if;

  return o.id;
end
$function$;

-- 事件的正数量行覆盖到的全部根（去重、排序）
create or replace function tj_preview.tj_gr_event_roots(p_event_id uuid)
 returns uuid[]
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select coalesce(pg_catalog.array_agg(distinct r.root order by r.root), '{}'::uuid[])
  from (
    select tj_preview.tj_gr_po_root(s.po_header_id) as root
    from tj_preview.tj_gr_line_sources s
    join tj_preview.tj_gr_receipt_lines l on l.id = s.receipt_line_id
    where s.receipt_event_id = p_event_id
      and l.accepted_qty > 0
      and s.accepted_qty > 0
  ) r
$function$;

-- -----------------------------------------------------------------------------
-- 2) GR 任务 scope：按根聚合（含该根下每一行的全部来源分配）
--    形状保持不变（worker/PAD 只读 line_id/line_no/item_code/uom/unit_price/
--    ordered_qty/accepted_qty/note/sources），避免 Windows 侧改动。
-- -----------------------------------------------------------------------------
create or replace function tj_preview.tj_gr_task_scope(p_event_id uuid, p_po_header_id uuid)
 returns jsonb
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'line_id', l.id,
      'line_no', l.line_no,
      'item_code', l.item_code,
      'description', l.description,
      'uom', l.uom,
      'unit_price', tj_preview.tj_gr_dec_text(l.unit_price),
      'ordered_qty', tj_preview.tj_gr_dec_text(coalesce(sc.ordered_qty, 0)),
      'accepted_qty', tj_preview.tj_gr_dec_text(coalesce(sc.qty, 0)),
      'note', l.note,
      'sources', coalesce(sc.sources, '[]'::jsonb)
    ) order by l.line_no, l.id::text
  ), '[]'::jsonb)
  from tj_preview.tj_gr_receipt_lines l
  join lateral (
    select
      pg_catalog.sum(s.accepted_qty) as qty,
      pg_catalog.sum(s.ordered_qty) as ordered_qty,
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'po_header_id', s.po_header_id,
          'po_id', h.po_id,
          'po_line_id', s.po_line_id,
          'ordered_qty', tj_preview.tj_gr_dec_text(s.ordered_qty),
          'accepted_qty', tj_preview.tj_gr_dec_text(s.accepted_qty)
        ) order by s.po_line_id::text
      ) as sources
    from tj_preview.tj_gr_line_sources s
    join tj_preview.tj_po_headers h on h.id = s.po_header_id
    where s.receipt_line_id = l.id
    having pg_catalog.count(*) > 0
  ) sc on true
  where l.receipt_event_id = p_event_id
    and exists (
      select 1
      from tj_preview.tj_gr_line_sources sx
      where sx.receipt_line_id = l.id
        and tj_preview.tj_gr_po_root(sx.po_header_id) = p_po_header_id
    )
$function$;

-- -----------------------------------------------------------------------------
-- 3) GR 任务 payload：source_refs 也按根聚合（保证 dispatch 校验的
--    source_refs 与 approved_event_snapshot 中同批行的分配完全一致）
-- -----------------------------------------------------------------------------
create or replace function tj_preview.tj_gr_task_payload(p_task_id uuid, p_event_id uuid, p_po_header_id uuid, p_irs_po_no text, p_evidence_sha256 text)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare
  e tj_preview.tj_gr_receipt_events%rowtype;
  v_po_id text;
  v_irs_invoice_no text;
  v_source_refs jsonb;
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
  );
end
$function$;

-- -----------------------------------------------------------------------------
-- 4) release core：按根产 po_push / GR 任务（同一根只有一个）
--    改动点（相对 20261130_gr_auto_release.sql）：
--      a. v_task_pos = distinct 根；
--      b. 缺映射按根判断，po_push 按根产，且同根已有未取消的 po_push 不再产；
--      c. 合并单根已有别的收货任务/GRN -> fail closed（一单一张 GRN）；
--      d. 覆盖断言改为按根比对；
--      e. po_push payload 用根的 po_id。
-- -----------------------------------------------------------------------------
create or replace function tj_preview.tj_gr_receipt_release_core(p_event_id uuid, p_actor uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_uid uuid := p_actor;
  v_id uuid := p_event_id;
  e tj_preview.tj_gr_receipt_events%rowtype;
  v_missing uuid[] := '{}';
  v_po uuid;
  m record;
  v_task_id uuid;
  v_payload jsonb;
  v_hash text;
  v_tasks jsonb;
  v_existing uuid;
  v_extras jsonb;
  v_task_pos uuid[];
  v_bad int;
  v_count int;
begin

  select * into e from tj_preview.tj_gr_receipt_events where id = v_id for update;
  if not found then
    perform tj_preview.tj_gr_fail('GR_NOT_FOUND', '收货事件不存在', pg_catalog.jsonb_build_object('id', v_id));
  end if;
  if e.status not in ('approved','waiting_mapping','released') then
    perform tj_preview.tj_gr_fail('GR_STATE', pg_catalog.format('当前状态 %s 不能释放任务', e.status),
      pg_catalog.jsonb_build_object('status', e.status));
  end if;
  if e.receive_date is null then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', '释放前必须有收货日期',
      pg_catalog.jsonb_build_object('receive_date', e.receive_date));
  end if;
  if pg_catalog.btrim(coalesce(e.invoice_no, '')) = ''
     and pg_catalog.btrim(coalesce(e.delivery_order_no, '')) = '' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION',
      '释放前必须至少有一个单据号（Invoice No 或 Delivery Order No；invoice-only 允许，但不能两者全空）',
      pg_catalog.jsonb_build_object('invoice_no', e.invoice_no, 'delivery_order_no', e.delivery_order_no));
  end if;
  if e.payload_sha256 is null then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', '事件缺少 payload_sha256，不能释放');
  end if;

  if e.status = 'released' then
    select coalesce(jsonb_agg(tj_preview.tj_gr_task_json(t.id) order by t.po_header_id::text), '[]'::jsonb)
      into v_tasks
    from tj_preview.tj_gr_tasks t where t.receipt_event_id = v_id;
    return pg_catalog.jsonb_build_object('event', tj_preview.tj_gr_event_json(v_id), 'tasks', v_tasks, 'missing_mappings', '[]'::jsonb);
  end if;

  perform tj_preview.tj_gr_event_check(v_id);

  -- 1) 有正数量但没有来源分配的额外行：明确阻塞
  select pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object(
             'line_id', l.id,
             'line_no', l.line_no,
             'item_code', l.item_code,
             'accepted_qty', tj_preview.tj_gr_dec_text(l.accepted_qty)
           ) order by l.line_no, l.id::text)
    into v_extras
  from tj_preview.tj_gr_receipt_lines l
  where l.receipt_event_id = v_id
    and l.accepted_qty > 0
    and not exists (select 1 from tj_preview.tj_gr_line_sources s where s.receipt_line_id = l.id);

  if v_extras is not null then
    update tj_preview.tj_gr_receipt_events
       set status = 'approved', updated_at = now()
     where id = v_id and status = 'waiting_mapping';

    insert into tj_preview.tj_gr_audit(actor, action, entity, entity_id, detail)
    values (v_uid, 'receipt_release_blocked', 'receipt_event', v_id::text,
            pg_catalog.jsonb_build_object('code', 'GR_EXTRA_ASSIGNMENT_REQUIRED', 'lines', v_extras));
    return pg_catalog.jsonb_build_object(
      'event', tj_preview.tj_gr_event_json(v_id),
      'tasks', '[]'::jsonb,
      'missing_mappings', '[]'::jsonb,
      'blocked', pg_catalog.jsonb_build_object(
        'code', 'GR_EXTRA_ASSIGNMENT_REQUIRED',
        'message', '存在没有来源 PO 的额外行：必须由审批人指定来源后才能释放，禁止自动猜映射',
        'lines', v_extras
      )
    );
  end if;

  -- 2) coverage 前置断言
  select pg_catalog.count(*) into v_bad
  from tj_preview.tj_gr_receipt_lines l
  where l.receipt_event_id = v_id
    and l.accepted_qty > 0
    and (select coalesce(pg_catalog.sum(s.accepted_qty), 0)
           from tj_preview.tj_gr_line_sources s where s.receipt_line_id = l.id) <> l.accepted_qty;

  if v_bad > 0 then
    perform tj_preview.tj_gr_fail('GR_STATE',
      pg_catalog.format('有 %s 条正数量行的来源分配合计与实收不一致，禁止释放', v_bad),
      pg_catalog.jsonb_build_object('lines', v_bad));
  end if;

  -- 2.5) 一行只能归属一个 IRS 单据（根）：跨合并/非合并的混合分配禁止
  select pg_catalog.count(*) into v_bad
  from (
    select s.receipt_line_id
    from tj_preview.tj_gr_line_sources s
    join tj_preview.tj_gr_receipt_lines l on l.id = s.receipt_line_id
    where s.receipt_event_id = v_id
      and l.accepted_qty > 0
      and s.accepted_qty > 0
    group by s.receipt_line_id
    having pg_catalog.count(distinct tj_preview.tj_gr_po_root(s.po_header_id)) > 1
  ) q;
  if v_bad > 0 then
    perform tj_preview.tj_gr_fail('GR_SOURCE_MISMATCH',
      pg_catalog.format('有 %s 条收货行同时指向不同的 IRS 单据（合并单/普通单），禁止拆单', v_bad),
      pg_catalog.jsonb_build_object('lines', v_bad));
  end if;

  -- 3) 任务按「根」建；只给有正数量来源分配的根建任务
  select pg_catalog.array_agg(distinct r.root order by r.root)
    into v_task_pos
  from (
    select tj_preview.tj_gr_po_root(s.po_header_id) as root
    from tj_preview.tj_gr_line_sources s
    join tj_preview.tj_gr_receipt_lines l on l.id = s.receipt_line_id
    where s.receipt_event_id = v_id
      and l.accepted_qty > 0
      and s.accepted_qty > 0
  ) r;

  if v_task_pos is null or pg_catalog.array_length(v_task_pos, 1) = 0 then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', '没有正数量的收货行，不能释放任务');
  end if;

  foreach v_po in array v_task_pos loop
    if not exists (select 1 from tj_preview.tj_gr_po_mappings mm
                    where mm.po_header_id = v_po and mm.verified_at is not null) then
      v_missing := v_missing || v_po;
    end if;
  end loop;

  if pg_catalog.array_length(v_missing, 1) > 0 then
    update tj_preview.tj_gr_receipt_events
       set status = 'waiting_mapping', updated_at = now()
     where id = v_id;
    insert into tj_preview.tj_gr_audit(actor, action, entity, entity_id, detail)
    values (v_uid, 'receipt_release_waiting_mapping', 'receipt_event', v_id::text,
            pg_catalog.jsonb_build_object('missing', to_jsonb(v_missing)));
    -- 自动 PO：按根产 po_push（合并单只推这一张；来源单永不单独推）
    foreach v_po in array v_missing loop
      insert into tj_preview.tj_gr_outbox (request_id, kind, po_header_id, payload, payload_sha256, mock_only, created_by)
      select 'po:' || gen_random_uuid()::text, 'po_push', v_po,
             pg_catalog.jsonb_build_object('po_id', h.po_id, 'po_header_id', v_po, 'revision', h.po_revision),
             tj_preview.tj_gr_sha256(h.po_id), false, v_uid
      from tj_preview.tj_po_headers h
      where h.id = v_po
        and not exists (
          select 1 from tj_preview.tj_gr_outbox o
          where o.kind = 'po_push' and o.po_header_id = v_po
            and o.status not in ('cancelled','superseded')
        )
      on conflict do nothing;
    end loop;
    return pg_catalog.jsonb_build_object(
      'event', tj_preview.tj_gr_event_json(v_id),
      'tasks', '[]'::jsonb,
      'missing_mappings', to_jsonb(v_missing)
    );
  end if;

  foreach v_po in array v_task_pos loop

    -- 串行化同一 IRS 单据的释放，防两个事件并发各建一张 GRN
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('tj_gr_root_release:' || v_po::text, 0));

    -- c) 合并单：一单一张 GRN（已有别的收货任务就停，绝不重复过账）
    if exists (select 1 from tj_preview.tj_po_headers h where h.id = v_po and h.po_type = 'combined')
       and exists (
         select 1 from tj_preview.tj_gr_tasks t
         join tj_preview.tj_gr_receipt_events e2 on e2.id = t.receipt_event_id
         where t.po_header_id = v_po
           and t.receipt_event_id <> v_id
           and t.status <> 'cancelled'
           and e2.status <> 'cancelled'
       ) then
      perform tj_preview.tj_gr_fail('GR_STATE',
        '该合并单已有收货任务/GRN，禁止第二张；如确需更正请人工作废原任务',
        pg_catalog.jsonb_build_object('po_header_id', v_po));
    end if;

    select * into m from tj_preview.tj_gr_po_mappings where po_header_id = v_po;

    select id into v_existing from tj_preview.tj_gr_tasks
     where receipt_event_id = v_id and event_revision = e.revision and po_header_id = v_po;

    if v_existing is null then
      v_task_id := gen_random_uuid();
      v_payload := tj_preview.tj_gr_task_payload(
        v_task_id, v_id, v_po, m.irs_po_no,
        tj_preview.tj_gr_sha256(m.evidence::text));
      v_hash := tj_preview.tj_gr_sha256(tj_preview.tj_gr_task_canonical(v_payload));

      insert into tj_preview.tj_gr_tasks (
        id, receipt_event_id, event_revision, po_header_id, irs_po_no,
        irs_invoice_no, payload, payload_sha256, event_payload_sha256, status, mock_only
      ) values (
        v_task_id, v_id, e.revision, v_po, m.irs_po_no,
        case
          when pg_catalog.btrim(coalesce(e.invoice_no, '')) <> '' then e.invoice_no
          when pg_catalog.btrim(coalesce(e.delivery_order_no, '')) <> '' then e.delivery_order_no
          else null
        end,
        v_payload, v_hash, e.payload_sha256, 'ready', false
      );

      insert into tj_preview.tj_gr_outbox (
        request_id, kind, task_id, receipt_event_id, po_header_id,
        payload, payload_sha256, status, mock_only, created_by
      ) values (
        'gr:' || v_task_id::text, 'gr_task_dispatch', v_task_id, v_id, v_po,
        v_payload, v_hash, 'pending', false, v_uid
      ) on conflict (request_id) do nothing;
    end if;
  end loop;

  -- 4) 覆盖断言：每条正数量来源分配必须进入其「根」任务的 scope
  select pg_catalog.count(*) into v_bad
  from tj_preview.tj_gr_line_sources s
  join tj_preview.tj_gr_receipt_lines l on l.id = s.receipt_line_id
  where s.receipt_event_id = v_id
    and l.accepted_qty > 0
    and s.accepted_qty > 0
    and not exists (
      select 1
      from tj_preview.tj_gr_tasks t
      where t.receipt_event_id = v_id
        and t.po_header_id = tj_preview.tj_gr_po_root(s.po_header_id)
        and exists (
          select 1 from pg_catalog.jsonb_array_elements(coalesce(t.payload -> 'scope' -> 'lines', '[]'::jsonb)) as x
          where (x.value ->> 'line_id') = l.id::text
            and exists (
              select 1 from pg_catalog.jsonb_array_elements(coalesce(x.value -> 'sources', '[]'::jsonb)) as y
              where (y.value ->> 'po_line_id') = s.po_line_id::text
                and (y.value ->> 'accepted_qty')::numeric = s.accepted_qty
            )
        )
    );

  if v_bad > 0 then
    perform tj_preview.tj_gr_fail('GR_STATE',
      pg_catalog.format('任务 scope 未完整覆盖 %s 条来源分配，禁止释放', v_bad),
      pg_catalog.jsonb_build_object('uncovered', v_bad));
  end if;

  select pg_catalog.count(*) into v_count from tj_preview.tj_gr_tasks where receipt_event_id = v_id;
  if v_count <> pg_catalog.array_length(v_task_pos, 1) then
    perform tj_preview.tj_gr_fail('GR_STATE',
      pg_catalog.format('任务数 %s 与正数量 IRS 单据数 %s 不一致', v_count, pg_catalog.array_length(v_task_pos, 1)));
  end if;

  update tj_preview.tj_gr_receipt_events
     set status = 'released', released_by = v_uid, released_at = now(), updated_at = now()
   where id = v_id;

  select coalesce(jsonb_agg(tj_preview.tj_gr_task_json(t.id) order by t.po_header_id::text), '[]'::jsonb)
    into v_tasks
  from tj_preview.tj_gr_tasks t where t.receipt_event_id = v_id;

  insert into tj_preview.tj_gr_audit(actor, action, entity, entity_id, detail)
  values (v_uid, 'receipt_release', 'receipt_event', v_id::text,
          pg_catalog.jsonb_build_object('tasks', pg_catalog.jsonb_array_length(v_tasks)));

  return pg_catalog.jsonb_build_object('event', tj_preview.tj_gr_event_json(v_id), 'tasks', v_tasks, 'missing_mappings', '[]'::jsonb);
end
$function$;

-- -----------------------------------------------------------------------------
-- 5) auto_release：缺映射判断也按根（否则根映射存在、来源行无映射时会永远卡住）
-- -----------------------------------------------------------------------------
create or replace function tj_preview.tj_gr_auto_release(p_event_id uuid, p_reason text DEFAULT 'auto'::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  e tj_preview.tj_gr_receipt_events%rowtype;
  v_uid uuid;
  v_missing int;
  v_res jsonb;
begin
  select * into e from tj_preview.tj_gr_receipt_events where id = p_event_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'GR_NOT_FOUND');
  end if;
  if e.status not in ('approved', 'waiting_mapping') then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'STATE', 'status', e.status);
  end if;
  v_uid := coalesce(e.approved_by, e.submitted_by);
  if v_uid is null then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'NO_APPROVER');
  end if;

  select pg_catalog.count(distinct rr.root::text) into v_missing
  from (
    select distinct s.po_header_id
      from tj_preview.tj_gr_line_sources s
      join tj_preview.tj_gr_receipt_lines l on l.id = s.receipt_line_id
     where s.receipt_event_id = p_event_id and l.accepted_qty > 0 and s.accepted_qty > 0
  ) src
  cross join lateral (select tj_preview.tj_gr_po_root(src.po_header_id) as root) rr
   where not exists (select 1 from tj_preview.tj_gr_po_mappings m
                      where m.po_header_id = rr.root and m.verified_at is not null);

  if v_missing > 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'MAPPING_MISSING', 'missing', v_missing);
  end if;

  begin
    v_res := tj_preview.tj_gr_receipt_release_core(p_event_id, v_uid);
  exception when others then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'RELEASE_ERROR', 'detail', sqlerrm);
  end;
  insert into tj_preview.tj_gr_audit(actor, action, entity, entity_id, detail)
  values (v_uid, 'auto_release', 'receipt_event', p_event_id::text,
          pg_catalog.jsonb_build_object('trigger', p_reason, 'result_ok', coalesce((v_res ->> 'blocked') is null, true)));
  return pg_catalog.jsonb_build_object('ok', true, 'reason', p_reason, 'result', v_res);
end
$function$;

-- -----------------------------------------------------------------------------
-- 6) 映射触发器：合并单映射回写后，找出「根 = 该合并单」的事件再自动 release
-- -----------------------------------------------------------------------------
create or replace function tj_preview.tj_gr_mapping_auto_release_trg()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  r record;
begin
  if new.verified_at is not null then
    for r in
      select distinct s.receipt_event_id
      from tj_preview.tj_gr_line_sources s
      join tj_preview.tj_po_headers h on h.id = s.po_header_id
      where s.po_header_id = new.po_header_id
         or exists (
              select 1 from tj_preview.tj_po_headers c
              where c.id = new.po_header_id
                and c.po_type = 'combined'
                and h.po_id = any (coalesce(c.source_po_ids, '{}'::text[])))
    loop
      perform tj_preview.tj_gr_auto_release(r.receipt_event_id, 'on_mapping_ack');
    end loop;
  end if;
  return new;
end
$function$;

-- -----------------------------------------------------------------------------
-- 7) event_json：missing_mappings 展示「根」；有正数量分配时不再逐来源单报缺
-- -----------------------------------------------------------------------------
create or replace function tj_preview.tj_gr_event_json(p_event_id uuid)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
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

-- -----------------------------------------------------------------------------
-- 8) po_push：允许「已批准冻结」的合并单请求推送（只写 outbox，不改 header status）
--    - combined 不能走 pending_push（冻结 guard 会拒绝整行 update，且没有意义）
--    - 幂等：同 request_id 走 request_begin；已有 active po_push 直接返回既有行
-- -----------------------------------------------------------------------------
create or replace function tj_preview.tj_gr_po_push(p_data jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_uid uuid;
  v_request text := p_data ->> 'request_id';
  v_cached jsonb;
  v_id uuid := (p_data ->> 'id')::uuid;
  v_po text;
  v_rev int := nullif(p_data ->> 'po_revision','')::int;
  v_outbox uuid;
  v_result jsonb;
  h tj_preview.tj_po_headers%rowtype;
  o tj_preview.tj_gr_outbox%rowtype;
begin
  v_uid := tj_preview.tj_gr_require_role(array['staff','approver']);

  v_cached := tj_preview.tj_gr_request_begin('po_push', v_request, p_data);
  if v_cached is not null then
    return v_cached;
  end if;

  select * into h from tj_preview.tj_po_headers where id = v_id for update;
  if not found then
    perform tj_preview.tj_gr_fail('GR_NOT_FOUND', 'PO 不存在');
  end if;

  -- 合并单：批准冻结 + 快照齐全才允许；只入 outbox，不改 status
  if h.po_type = 'combined' then
    if h.status <> 'confirmed' or not coalesce(h.frozen, false)
       or h.approved_at is null or h.source_sha256 is null then
      perform tj_preview.tj_gr_fail('GR_STATE', '合并单未批准冻结，不能推送',
        pg_catalog.jsonb_build_object('po_id', h.po_id, 'status', h.status));
    end if;
    if coalesce(pg_catalog.array_length(h.source_po_ids, 1), 0) < 2 then
      perform tj_preview.tj_gr_fail('GR_STATE', '合并单缺少来源单，不能推送',
        pg_catalog.jsonb_build_object('po_id', h.po_id));
    end if;
    if exists (select 1 from tj_preview.tj_po_push_intents i where i.po_header_id = v_id) then
      perform tj_preview.tj_gr_fail('GR_STATE', '该合并单已有历史投递意图，禁止再次请求推送（需人工核对）',
        pg_catalog.jsonb_build_object('po_id', h.po_id));
    end if;

    select * into o from tj_preview.tj_gr_outbox
     where kind = 'po_push' and po_header_id = v_id
       and status in ('pending','dispatched')
     order by created_at limit 1;
    if found then
      v_result := pg_catalog.jsonb_build_object('po_id', h.po_id, 'status', o.status,
        'outbox_id', o.id, 'request_id', o.request_id, 'already_queued', true);
      perform tj_preview.tj_gr_request_done('po_push', v_request, p_data, v_result);
      return v_result;
    end if;

    insert into tj_preview.tj_gr_outbox (request_id, kind, po_header_id, payload, payload_sha256, mock_only, created_by)
    values (v_request, 'po_push', v_id,
            pg_catalog.jsonb_build_object('po_id', h.po_id, 'po_header_id', v_id, 'revision', h.po_revision),
            tj_preview.tj_gr_sha256(h.po_id), false, v_uid)
    on conflict (request_id) do nothing
    returning id into v_outbox;

    v_result := pg_catalog.jsonb_build_object('po_id', h.po_id, 'status', h.status,
      'outbox_id', v_outbox, 'request_id', v_request);
    perform tj_preview.tj_gr_request_done('po_push', v_request, p_data, v_result);
    return v_result;
  end if;

  -- 普通单：保持原行为（CAS -> pending_push）
  update tj_preview.tj_po_headers set status = 'pending_push', updated_at = now()
   where id = v_id
     and status = 'confirmed'
     and frozen = false
     and (v_rev is null or po_revision = v_rev)
  returning po_id into v_po;

  if v_po is null then
    perform tj_preview.tj_gr_fail('GR_STATE', 'CAS 失败：PO 状态/修订已变化或已冻结，未推送',
      pg_catalog.jsonb_build_object('id', v_id));
  end if;

  insert into tj_preview.tj_gr_outbox (request_id, kind, po_header_id, payload, payload_sha256, mock_only, created_by)
  values (v_request, 'po_push', v_id,
          pg_catalog.jsonb_build_object('po_id', v_po, 'po_header_id', v_id, 'revision', v_rev),
          tj_preview.tj_gr_sha256(v_po), false, v_uid)
  on conflict (request_id) do nothing
  returning id into v_outbox;

  v_result := pg_catalog.jsonb_build_object('po_id', v_po, 'status', 'pending_push',
    'outbox_id', v_outbox, 'request_id', v_request);
  perform tj_preview.tj_gr_request_done('po_push', v_request, p_data, v_result);
  return v_result;
end
$function$;

-- =============================================================================
-- 注意：
--   * 合并单 header 冻结后不可 update（tj_po_header_frozen_guard 整行比对），
--     因此合并单的 irs_po_no / irs_grn_no 不会回写到 header；真相在
--     tj_gr_po_mappings（PO 号）与 tj_gr_tasks/tj_gr_receipt_events（GRN 号）。
--   * 来源单的 status 仍保持 'combined'（阻止单独推送），不新增 po 状态。
-- =============================================================================

revoke all on function tj_preview.tj_gr_po_root(uuid) from public, anon, authenticated;
revoke all on function tj_preview.tj_gr_event_roots(uuid) from public, anon, authenticated;
