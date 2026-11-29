-- 收货列表直接带出 IRS 收货单号（用户看不懂内部事件号，要的是 GN 号）
-- 只增字段，不改状态机与权限。幂等：重复执行结果一致。
create or replace function tj_preview.tj_gr_event_summary_json(p_event_id uuid)
returns jsonb
language sql
stable security definer
set search_path to ''
as $function$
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
    'warnings', e.warnings,
    'exception_count', pg_catalog.jsonb_array_length(e.exceptions),
    'created_at', tj_preview.tj_gr_ts_text(e.created_at),
    'updated_at', tj_preview.tj_gr_ts_text(e.updated_at)
  )
  from tj_preview.tj_gr_receipt_events e
  where e.id = p_event_id
$function$;
