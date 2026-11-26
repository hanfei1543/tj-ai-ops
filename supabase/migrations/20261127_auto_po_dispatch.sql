-- 2026-11-27 auto PO→auto GR 接线（已部署到线上 tj_preview）
-- 1) 放开 po_push 预览隔离硬闸（原 GR_PUSH_BLOCKED 挡死）；
-- 2) receipt_release 缺映射时自动产 po_push 任务（先 auto PO 建 IRS PO → mapping 回写 → 再 release 产 gr 任务）。
-- 说明：线上函数较 20261113 迁移已演进（mock_only 已改 false），本文件以线上 pg_get_functiondef 为源。

CREATE OR REPLACE FUNCTION tj_preview.tj_gr_po_push(p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid;
  v_request text := p_data ->> 'request_id';
  v_cached jsonb;
  v_id uuid := (p_data ->> 'id')::uuid;
  v_po text;
  v_rev int := nullif(p_data ->> 'po_revision','')::int;
  v_outbox uuid;
  v_result jsonb;
begin
  v_uid := tj_preview.tj_gr_require_role(array['staff','approver']);

  v_cached := tj_preview.tj_gr_request_begin('po_push', v_request, p_data);
  if v_cached is not null then
    return v_cached;
  end if;

  -- 严格 CAS：不改 7 列业务字段、不改明细，只推进状态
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
$function$

CREATE OR REPLACE FUNCTION tj_preview.tj_gr_receipt_release(p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid;
  v_id uuid := (p_data ->> 'id')::uuid;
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
  v_uid := tj_preview.tj_gr_require_role(array['approver']);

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
  -- invoice-only 必须允许；但发票号与 DO 全空不得放出正式 GR
  if pg_catalog.btrim(coalesce(e.invoice_no, '')) = ''
     and pg_catalog.btrim(coalesce(e.delivery_order_no, '')) = '' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION',
      '释放前必须至少有一个单据号（Invoice No 或 Delivery Order No；invoice-only 允许，但不能两者全空）',
      pg_catalog.jsonb_build_object('invoice_no', e.invoice_no, 'delivery_order_no', e.delivery_order_no));
  end if;
  if e.payload_sha256 is null then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', '事件缺少 payload_sha256，不能释放');
  end if;

  -- 已释放：幂等返回现有任务
  if e.status = 'released' then
    select coalesce(jsonb_agg(tj_preview.tj_gr_task_json(t.id) order by t.po_header_id::text), '[]'::jsonb)
      into v_tasks
    from tj_preview.tj_gr_tasks t where t.receipt_event_id = v_id;
    return pg_catalog.jsonb_build_object('event', tj_preview.tj_gr_event_json(v_id), 'tasks', v_tasks, 'missing_mappings', '[]'::jsonb);
  end if;

  -- 0) 来源当前状态/字段必须仍与保存快照一致（不合法会 raise，绝不静默）
  perform tj_preview.tj_gr_event_check(v_id);

  -- 1) 有正数量但没有来源分配的额外行：明确阻塞，保持 approved，不静默丢任务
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
    -- 明确阻塞：保持 approved（waiting_mapping 也归位 approved），不建任务、不猜归属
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

  -- 2) coverage 前置断言：每条正数量行必须恰好由来源分配覆盖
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

  -- 3) 只给“有正数量来源分配”的 PO 建任务；0 数量来源不要求映射、不建空任务
  select pg_catalog.array_agg(distinct s.po_header_id order by s.po_header_id)
    into v_task_pos
  from tj_preview.tj_gr_line_sources s
  join tj_preview.tj_gr_receipt_lines l on l.id = s.receipt_line_id
  where s.receipt_event_id = v_id
    and l.accepted_qty > 0
    and s.accepted_qty > 0;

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
    -- 自动 PO：为每个缺映射的 PO 产 po_push 任务（先 auto PO 建 IRS PO → mapping 回写 → 再 release 产 gr 任务）
    foreach v_po in array v_missing loop
      insert into tj_preview.tj_gr_outbox (request_id, kind, po_header_id, payload, payload_sha256, mock_only, created_by)
      select 'po:' || gen_random_uuid()::text, 'po_push', v_po,
             pg_catalog.jsonb_build_object('po_id', h.po_id, 'po_header_id', v_po, 'revision', h.po_revision),
             tj_preview.tj_gr_sha256(h.po_id), false, v_uid
      from tj_preview.tj_po_headers h
      where h.id = v_po
        and not exists (
          select 1 from tj_preview.tj_gr_outbox o
          where o.kind = 'po_push' and o.po_header_id = v_po and o.status = 'pending'
        );
    end loop;
    return pg_catalog.jsonb_build_object(
      'event', tj_preview.tj_gr_event_json(v_id),
      'tasks', '[]'::jsonb,
      'missing_mappings', to_jsonb(v_missing)
    );
  end if;

  foreach v_po in array v_task_pos loop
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

  -- 4) 覆盖断言：每条正数量行的每条正数量来源分配都必须恰好进入对应 PO 的任务 scope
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
        and t.po_header_id = s.po_header_id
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
      pg_catalog.format('任务数 %s 与正数量来源 PO 数 %s 不一致', v_count, pg_catalog.array_length(v_task_pos, 1)));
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
$function$
