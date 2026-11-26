-- 2026-11-27 auto PO→auto GR 接线 · mapping 回写（po_mapping_ack）
-- auto PO 在 IRS 拿号后，worker 把 IRS PO 号写回 tj_preview.tj_gr_po_mappings，
-- 使 receipt_release 不再卡 waiting_mapping，GR 能接上。
-- 与 mapping_set 同一张表/同一 upsert 语义，但角色放宽到 executor（worker 账号），
-- 且入参用 po_id（文本单号，worker 从 XLSX 文件名得到）反查 po_header_id uuid。
-- 线上函数以 pg_get_functiondef 为源（见 scratch/live_tj_gr_api.sql）。

CREATE OR REPLACE FUNCTION tj_preview.tj_gr_po_mapping_ack(p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid;
  v_po_id text := p_data ->> 'po_id';
  v_po uuid;
  v_irs text := p_data ->> 'irs_po_no';
  v_evidence jsonb := coalesce(p_data -> 'evidence', '{}'::jsonb);
  v_count int;
  v_row tj_preview.tj_gr_po_mappings%rowtype;
begin
  v_uid := tj_preview.tj_gr_require_role(array['executor','approver']);

  if v_po_id is null or btrim(v_po_id) = '' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'po_id 必填',
      pg_catalog.jsonb_build_object('field', 'po_id'));
  end if;

  -- 按 po_id（文本单号）反查 po_header_id uuid；歧义/缺失都硬拦，绝不猜。
  select count(*) into v_count from tj_preview.tj_po_headers where po_id = v_po_id;
  if v_count = 0 then
    perform tj_preview.tj_gr_fail('GR_NOT_FOUND', 'PO 不存在',
      pg_catalog.jsonb_build_object('po_id', v_po_id));
  end if;
  if v_count > 1 then
    perform tj_preview.tj_gr_fail('GR_STATE', 'po_id 不唯一，无法回写映射',
      pg_catalog.jsonb_build_object('po_id', v_po_id));
  end if;
  select id into v_po from tj_preview.tj_po_headers where po_id = v_po_id;

  if v_irs is null or btrim(v_irs) = '' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'irs_po_no 必填（编号内容原样保存，不校验数字格式）',
      pg_catalog.jsonb_build_object('field', 'irs_po_no'));
  end if;
  if pg_catalog.jsonb_typeof(v_evidence) <> 'object' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'evidence 必须是对象');
  end if;
  if coalesce(btrim(v_evidence ->> 'checked_by'), '') = '' then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'evidence.checked_by 必填（记录回写来源，不是布尔标志）',
      pg_catalog.jsonb_build_object('field', 'evidence.checked_by'));
  end if;
  begin
    if (v_evidence ->> 'checked_at') is null or (v_evidence ->> 'checked_at')::timestamptz is null then
      perform tj_preview.tj_gr_fail('GR_VALIDATION', 'evidence.checked_at 必须是有效时间');
    end if;
  exception when others then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'evidence.checked_at 必须是有效时间');
  end;
  if v_evidence ? 'irs_po_no' and (v_evidence ->> 'irs_po_no') is distinct from v_irs then
    perform tj_preview.tj_gr_fail('GR_VALIDATION', 'evidence.irs_po_no 与 irs_po_no 不一致');
  end if;

  insert into tj_preview.tj_gr_po_mappings as m
    (po_header_id, irs_po_no, evidence, verified_by, verified_at)
  values (v_po, v_irs, v_evidence, v_uid, now())
  on conflict (po_header_id) do update
    set irs_po_no = excluded.irs_po_no,
        evidence = excluded.evidence,
        verified_by = excluded.verified_by,
        verified_at = excluded.verified_at,
        updated_at = now()
  returning * into v_row;

  insert into tj_preview.tj_gr_audit(actor, action, entity, entity_id, detail)
  values (v_uid, 'po_mapping_ack', 'po_header', v_po::text,
          pg_catalog.jsonb_build_object('po_id', v_po_id, 'irs_po_no', v_irs));

  return pg_catalog.jsonb_build_object(
    'po_header_id', v_row.po_header_id,
    'po_id', v_po_id,
    'irs_po_no', v_row.irs_po_no,
    'evidence', v_row.evidence,
    'verified_by', v_row.verified_by,
    'verified_at', tj_preview.tj_gr_ts_text(v_row.verified_at)
  );
end
$function$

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
$function$