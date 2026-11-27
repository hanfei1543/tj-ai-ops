-- 2026-11-27 PO worker 能力门禁三缺陷修复（root cause：worker 永不 claim PO）
--
-- 缺陷 1/2：po-ack-adapter / po-preflight-adapter 硬编码 public schema，
--   但 tj_po_push_intents / tj_gr_po_mappings / tj_gr_api / tj_po_ack_ingest 全在 tj_preview。
--   且 tj_po_push_intents 开 RLS 无 policy，executor 读到空数组 → 预检恒 PO_PUSH_INTENT_MISSING。
-- 缺陷 3：po-ack-adapter 能力探测走 GET /rest/v1/ OpenAPI（anon 恒 401），改走 session 的 can.po_ack。
--
-- 本迁移只覆盖 DBA 侧两处；worker 代码修复见同 commit 的
--   scripts/windows/gr-worker/{po-ack-adapter,po-preflight-adapter,pad-adapter}.mjs

-- A) 允许 authenticated（executor）读投递意图表（本单 delivered + xlsx_sha256 预检的前提）
alter table tj_preview.tj_po_push_intents enable row level security;
drop policy if exists "push_intents_select" on tj_preview.tj_po_push_intents;
create policy "push_intents_select" on tj_preview.tj_po_push_intents
  for select to authenticated using (true);

-- B) session 的 can 增加 po_ack 存在性标志（tj_po_ack_ingest 已部署 = true）
CREATE OR REPLACE FUNCTION tj_preview.tj_gr_api(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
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
