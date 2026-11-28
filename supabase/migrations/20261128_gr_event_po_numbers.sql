-- 20261128: 收货事件 JSON 加 PO 编号（po_numbers / sources.po_number），供 UI 显示 PO 编号而非 UUID。
-- 基于线上 tj_preview 现状增量改写（只加只读字段，不改写入/数据）。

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
    'warnings', e.warnings,
    'exception_count', pg_catalog.jsonb_array_length(e.exceptions),
    'created_at', tj_preview.tj_gr_ts_text(e.created_at),
    'updated_at', tj_preview.tj_gr_ts_text(e.updated_at)
  )
  from tj_preview.tj_gr_receipt_events e
  where e.id = p_event_id
$function$


CREATE OR REPLACE FUNCTION tj_preview.tj_gr_event_json(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_json jsonb;
begin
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
    'missing_mappings', coalesce((
      select pg_catalog.jsonb_agg(x.po_id)
      from pg_catalog.unnest(e.po_ids) as x(po_id)
      where not exists (
        select 1 from tj_preview.tj_gr_po_mappings m where m.po_header_id = x.po_id
      )
    ), '[]'::jsonb)
  )
  into v_json
  from tj_preview.tj_gr_receipt_events e
  where e.id = p_event_id;

  return v_json;
end
$function$

