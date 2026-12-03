-- 2026-12-03：冻结 PO 允许 IRS 回写字段（合并单 066 由 PO worker 保存后 po_ack 回写 irs_po_no/erp_status）
-- 其他字段仍整行锁死；白名单与 tj_po_preview_snapshot_guard 一致，另加 GRN 回写字段。
CREATE OR REPLACE FUNCTION tj_preview.tj_po_header_frozen_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_wb text[] := array['irs_po_no','irs_po_no_verified_at','irs_po_no_verified_by',
                       'irs_grn_no','irs_grn_no_verified_at','irs_grn_no_verified_by',
                       'erp_status','updated_at'];
begin
  if tg_op = 'DELETE' then
    if coalesce(old.frozen, false) then
      raise exception '已批准冻结的 PO 不可删除（po_id=%）', old.po_id
        using errcode = 'check_violation';
    end if;
    return old;
  end if;

  if coalesce(old.frozen, false)
     and (pg_catalog.to_jsonb(new) - v_wb) is distinct from (pg_catalog.to_jsonb(old) - v_wb) then
    raise exception '已批准冻结的 PO 整行不可修改（po_id=%）：不能解冻/改类型/改来源/改日期/改摘要/改审批字段',
      old.po_id
      using errcode = 'check_violation';
  end if;

  if old.po_type = 'combined'
     and old.status = 'confirmed'
     and new.website_po_date is distinct from old.website_po_date then
    raise exception '合并单 % 批准后 Website PO Date 已冻结，不可修改', old.po_id
      using errcode = 'check_violation';
  end if;

  return new;
end
$function$;
