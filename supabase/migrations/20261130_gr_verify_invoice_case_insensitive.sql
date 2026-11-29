-- 2026-11-30: tj_gr_verify_evidence 发票号比较改为大小写不敏感（IRS 大写 T555684 vs 网站小写 t555684 导致 GRN 已验证任务被误判 needs_review）。
-- 仅放宽大小写；其余逐字段比对不变。
CREATE OR REPLACE FUNCTION tj_preview.tj_gr_verify_evidence(p_task_id uuid, p_evidence jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  t tj_preview.tj_gr_tasks%rowtype;
  v_snap jsonb;
  v_scope jsonb;
  v_mism jsonb := '[]'::jsonb;
  v_lines jsonb;
  v_line jsonb;
  v_got jsonb;
  v_expected_irs text;
  v_expected_inv text;
  v_expected_irs_invoice text;
  v_grn text;
  v_ref text;
  v_saved_at timestamptz;
  v_count int;
  v_exp_sources jsonb;
  v_got_sources jsonb;
  v_src_exp jsonb;
  v_scope_now jsonb;
  v_payload_hash text;
begin
  select * into t from tj_preview.tj_gr_tasks where id = p_task_id;
  if not found then
    perform tj_preview.tj_gr_fail('GR_NOT_FOUND', '任务不存在', pg_catalog.jsonb_build_object('task_id', p_task_id));
  end if;

  v_snap := coalesce(t.payload -> 'approved_event_snapshot', t.payload -> 'event', '{}'::jsonb);
  v_scope := coalesce(t.payload -> 'scope' -> 'lines', '[]'::jsonb);
  v_lines := p_evidence -> 'lines';

  -- 1) bridge_ok 必须是 JSON boolean true（"yes"/"true" 一律不通过，且不 cast 报错）
  if pg_catalog.jsonb_typeof(p_evidence -> 'bridge_ok') is distinct from 'boolean'
     or (p_evidence -> 'bridge_ok') is distinct from 'true'::jsonb then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('bridge', 'bridge_ok', 'true'::jsonb, p_evidence -> 'bridge_ok'));
  end if;

  if t.environment is distinct from 'preview' then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('environment', 'environment', to_jsonb('preview'::text), to_jsonb(t.environment)));
  end if;
  if t.schema_version is distinct from 'tj.gr.v1' then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('schema', 'schema', to_jsonb('tj.gr.v1'::text), to_jsonb(t.schema_version)));
  end if;

  -- 2) 映射：IRS PO + GRN
  if p_evidence ->> 'irs_po_no' is distinct from t.irs_po_no then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('mapping', 'irs_po_no', to_jsonb(t.irs_po_no), p_evidence -> 'irs_po_no'));
  end if;

  v_grn := nullif(pg_catalog.btrim(coalesce(p_evidence ->> 'irs_grn_no', '')), '');
  if v_grn is null then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('mapping', 'irs_grn_no', pg_catalog.to_jsonb('nonblank'::text), p_evidence -> 'irs_grn_no'));
  end if;

  -- 3) 核对证据来源 + 保存时间
  v_ref := nullif(pg_catalog.btrim(coalesce(p_evidence ->> 'evidence_ref', '')), '');
  if v_ref is null then
    v_ref := nullif(pg_catalog.btrim(coalesce(p_evidence ->> 'source', '')), '');
  end if;
  if v_ref is null then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('evidence', 'evidence_ref', pg_catalog.to_jsonb('nonblank'::text),
        coalesce(p_evidence -> 'evidence_ref', p_evidence -> 'source')));
  end if;

  begin
    v_saved_at := (p_evidence ->> 'saved_at')::timestamptz;
    if v_saved_at is null then
      v_mism := v_mism || pg_catalog.jsonb_build_array(
        tj_preview.tj_gr_mm('header', 'saved_at', pg_catalog.to_jsonb('timestamp'::text), p_evidence -> 'saved_at'));
    end if;
  exception when others then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('header', 'saved_at', pg_catalog.to_jsonb('timestamp'::text), p_evidence -> 'saved_at'));
  end;

  -- 4) 日期：收货日期必填；可选发票日期按批准原值比较，NULL 不猜日期。
  if nullif(pg_catalog.btrim(coalesce(p_evidence ->> 'receive_date', '')), '') is null
     or (p_evidence ->> 'receive_date') is distinct from (v_snap ->> 'receive_date') then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('header', 'receive_date', v_snap -> 'receive_date', p_evidence -> 'receive_date'));
  end if;

  if (p_evidence ->> 'invoice_date') is distinct from (v_snap ->> 'invoice_date') then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('header', 'invoice_date',
        v_snap -> 'invoice_date', p_evidence -> 'invoice_date'));
  end if;

  -- 5) IRS 发票号（selected）：有发票号用发票号，否则 DO 原字符串
  v_expected_inv := case
    when pg_catalog.btrim(coalesce(v_snap ->> 'invoice_no', '')) <> '' then v_snap ->> 'invoice_no'
    when pg_catalog.btrim(coalesce(v_snap ->> 'delivery_order_no', '')) <> '' then v_snap ->> 'delivery_order_no'
    else null
  end;
  v_expected_irs_invoice := coalesce(t.payload -> 'mapping' ->> 'irs_invoice_no', v_expected_inv);
  -- 发票号大小写不敏感（IRS 侧常按大写存/显示，网站保存可能小写；仅大小写不同视为同一单据）
  if v_expected_irs_invoice is null
     or pg_catalog.upper(pg_catalog.btrim(coalesce(p_evidence ->> 'irs_invoice_no', '')))
        is distinct from pg_catalog.upper(pg_catalog.btrim(v_expected_irs_invoice)) then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('mapping', 'irs_invoice_no',
        to_jsonb(v_expected_irs_invoice), p_evidence -> 'irs_invoice_no'));
  end if;

  if coalesce(v_snap ->> 'supplier_code', '') <> coalesce(p_evidence ->> 'supplier_code', '') then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('header', 'supplier_code',
        v_snap -> 'supplier_code', p_evidence -> 'supplier_code'));
  end if;

  if nullif(pg_catalog.btrim(coalesce(p_evidence ->> 'invoice_no', '')), '')
       is distinct from nullif(pg_catalog.btrim(coalesce(v_snap ->> 'invoice_no', '')), '') then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('header', 'invoice_no', v_snap -> 'invoice_no', p_evidence -> 'invoice_no'));
  end if;
  if nullif(pg_catalog.btrim(coalesce(p_evidence ->> 'delivery_order_no', '')), '')
       is distinct from nullif(pg_catalog.btrim(coalesce(v_snap ->> 'delivery_order_no', '')), '') then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('header', 'delivery_order_no',
        v_snap -> 'delivery_order_no', p_evidence -> 'delivery_order_no'));
  end if;

  -- 6) 行：必须是数组；不得重复 line_id；不多不少
  if pg_catalog.jsonb_typeof(v_lines) is distinct from 'array' then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('lines', 'lines', pg_catalog.to_jsonb('array'::text), to_jsonb(pg_catalog.jsonb_typeof(v_lines))));
    return pg_catalog.jsonb_build_object('ok', false, 'mismatches', v_mism);
  end if;

  if pg_catalog.jsonb_array_length(v_lines) = 0 then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('lines', 'lines', to_jsonb(pg_catalog.jsonb_array_length(v_scope)), '0'::jsonb));
  end if;

  select pg_catalog.count(*) into v_count
  from (
    select x.value ->> 'line_id' as lid
    from pg_catalog.jsonb_array_elements(v_lines) as x
    group by 1 having pg_catalog.count(*) > 1
  ) d;
  if v_count > 0 then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('line_duplicate', 'line_id', pg_catalog.to_jsonb('unique'::text), to_jsonb(v_count)));
  end if;

  for v_line in select value from pg_catalog.jsonb_array_elements(v_scope) loop
    select value into v_got
    from pg_catalog.jsonb_array_elements(v_lines)
    where value ->> 'line_id' = v_line ->> 'line_id'
    limit 1;

    if v_got is null then
      v_mism := v_mism || pg_catalog.jsonb_build_array(
        tj_preview.tj_gr_mm('line_missing', 'line', v_line -> 'line_id', pg_catalog.to_jsonb(null::text)));
      continue;
    end if;

    if (v_got ->> 'line_no') is distinct from (v_line ->> 'line_no') then
      v_mism := v_mism || pg_catalog.jsonb_build_array(
        tj_preview.tj_gr_mm('line', 'line_no', v_line -> 'line_no', v_got -> 'line_no', (v_line ->> 'line_id')::uuid));
    end if;
    if (v_got ->> 'item_code') is distinct from (v_line ->> 'item_code') then
      v_mism := v_mism || pg_catalog.jsonb_build_array(
        tj_preview.tj_gr_mm('line', 'item_code', v_line -> 'item_code', v_got -> 'item_code', (v_line ->> 'line_id')::uuid));
    end if;
    if coalesce(v_got ->> 'uom', '') <> coalesce(v_line ->> 'uom', '') then
      v_mism := v_mism || pg_catalog.jsonb_build_array(
        tj_preview.tj_gr_mm('line', 'uom', v_line -> 'uom', v_got -> 'uom', (v_line ->> 'line_id')::uuid));
    end if;

    begin
      if tj_preview.tj_gr_dec(v_got -> 'qty', 'qty') is distinct from (v_line ->> 'accepted_qty')::numeric then
        v_mism := v_mism || pg_catalog.jsonb_build_array(
          tj_preview.tj_gr_mm('line', 'qty', v_line -> 'accepted_qty', v_got -> 'qty', (v_line ->> 'line_id')::uuid));
      end if;
    exception when others then
      v_mism := v_mism || pg_catalog.jsonb_build_array(
        tj_preview.tj_gr_mm('line', 'qty', v_line -> 'accepted_qty', v_got -> 'qty', (v_line ->> 'line_id')::uuid));
    end;

    begin
      if tj_preview.tj_gr_dec(v_got -> 'unit_price', 'unit_price') is distinct from (v_line ->> 'unit_price')::numeric then
        v_mism := v_mism || pg_catalog.jsonb_build_array(
          tj_preview.tj_gr_mm('line', 'unit_price', v_line -> 'unit_price', v_got -> 'unit_price', (v_line ->> 'line_id')::uuid));
      end if;
    exception when others then
      v_mism := v_mism || pg_catalog.jsonb_build_array(
        tj_preview.tj_gr_mm('line', 'unit_price', v_line -> 'unit_price', v_got -> 'unit_price', (v_line ->> 'line_id')::uuid));
    end;

    -- 7) 来源分配逐条匹配（po_line_id + 数量），不能只给行合计
    v_exp_sources := coalesce(v_line -> 'sources', '[]'::jsonb);
    v_got_sources := coalesce(v_got -> 'sources', v_got -> 'source_allocations');

    if pg_catalog.jsonb_typeof(v_got_sources) is distinct from 'array' then
      v_mism := v_mism || pg_catalog.jsonb_build_array(
        tj_preview.tj_gr_mm('line', 'source_allocations',
          to_jsonb(pg_catalog.jsonb_array_length(v_exp_sources)), pg_catalog.to_jsonb(null::text), (v_line ->> 'line_id')::uuid));
    elsif pg_catalog.jsonb_array_length(v_got_sources) <> pg_catalog.jsonb_array_length(v_exp_sources) then
      v_mism := v_mism || pg_catalog.jsonb_build_array(
        tj_preview.tj_gr_mm('line', 'source_allocations',
          to_jsonb(pg_catalog.jsonb_array_length(v_exp_sources)),
          to_jsonb(pg_catalog.jsonb_array_length(v_got_sources)), (v_line ->> 'line_id')::uuid));
    else
      for v_src_exp in select value from pg_catalog.jsonb_array_elements(v_exp_sources) loop
        if not exists (
          select 1
          from pg_catalog.jsonb_array_elements(v_got_sources) as g
          where (g.value ->> 'po_line_id') = (v_src_exp ->> 'po_line_id')
            and tj_preview.tj_gr_dec(g.value -> 'accepted_qty', 'source.accepted_qty')
                = (v_src_exp ->> 'accepted_qty')::numeric
        ) then
          v_mism := v_mism || pg_catalog.jsonb_build_array(
            tj_preview.tj_gr_mm('line', 'source_allocations',
              v_line -> 'sources', v_got_sources, (v_line ->> 'line_id')::uuid));
        end if;
      end loop;
    end if;
  end loop;

  -- 多余行（证据里出现了该 PO 切片没有的行）
  for v_got in select value from pg_catalog.jsonb_array_elements(v_lines) loop
    if not exists (
      select 1 from pg_catalog.jsonb_array_elements(v_scope)
      where value ->> 'line_id' = v_got ->> 'line_id'
    ) then
      v_mism := v_mism || pg_catalog.jsonb_build_array(
        tj_preview.tj_gr_mm('line_unexpected', 'line_id', pg_catalog.to_jsonb(null::text), v_got -> 'line_id',
          nullif(v_got ->> 'line_id', '')::uuid));
    end if;
  end loop;

  -- 8) scope 一致：payload 里的切片必须与当前事件重算完全一致
  v_scope_now := tj_preview.tj_gr_task_scope(t.receipt_event_id, t.po_header_id);
  if v_scope_now is distinct from v_scope then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('scope', 'scope', pg_catalog.to_jsonb('recomputed'::text), pg_catalog.to_jsonb('payload'::text)));
  end if;

  -- 9) 任务 payload 哈希必须能由 payload 自身复算
  v_payload_hash := tj_preview.tj_gr_sha256(tj_preview.tj_gr_task_canonical(t.payload));
  if v_payload_hash is distinct from t.payload_sha256 then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('task', 'payload_sha256', to_jsonb(t.payload_sha256), to_jsonb(v_payload_hash)));
  end if;

  -- 10) 事件冻结哈希：当前事件重算必须等于 release 时冻结值（且与快照一致）
  v_payload_hash := tj_preview.tj_gr_event_hash(t.receipt_event_id);
  if v_payload_hash is distinct from t.event_payload_sha256
     or coalesce(v_snap ->> 'payload_sha256', '') is distinct from coalesce(t.event_payload_sha256, '') then
    v_mism := v_mism || pg_catalog.jsonb_build_array(
      tj_preview.tj_gr_mm('event', 'event_payload_sha256',
        to_jsonb(t.event_payload_sha256), to_jsonb(v_payload_hash)));
  end if;

  return pg_catalog.jsonb_build_object('ok', pg_catalog.jsonb_array_length(v_mism) = 0, 'mismatches', v_mism);
end
$function$
;
