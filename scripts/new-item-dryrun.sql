-- 新增货品干跑断言：拼在 supabase/migrations/20261223b_new_item_requests.sql 后面，作为同一次 query 请求发送
-- （不要加 begin/commit）。末尾 raise 'DRYRUN_RESULT {...}' 让整批回滚；看到 "ok": true 才算过。
-- 用假的成员 uid（事务内插入、整体回滚）。
do $dry$
declare
  staff uuid := '00000000-0000-4000-8000-00000000a001';
  exec_ uuid := '00000000-0000-4000-8000-00000000a002';
  cat text; cat2 text; sup text;
  a jsonb; b jsonb; c jsonb; r jsonb; m jsonb; hid uuid;
  base_serial bigint; n int; out jsonb := '{}'::jsonb;
  passed int := 0;
  procedure_name text;
  err text;

begin
  insert into tj_preview.tj_gr_memberships(user_id, role, active) values (staff, 'staff', true), (exec_, 'executor', true);
  select code into cat from tj_preview.tj_item_categories where code = '1050006';
  cat2 := '1050007';
  select code into sup from tj_preview.tj_suppliers s
    where not exists (select 1 from tj_preview.tj_supplier_tags t where t.supplier_code = s.code) order by code limit 1;
  perform set_config('request.jwt.claim.sub', staff::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);

  m := tj_preview.tj_gr_api('session', '{}');
  if not (m->'can'->>'item_request_save')::boolean or (m->'can'->>'item_request_result')::boolean then raise exception 'FAIL session.can staff'; end if;
  m := tj_preview.tj_gr_api('item_meta', '{}');
  out := out || jsonb_build_object('categories', jsonb_array_length(m->'categories'), 'uom_first', m->'uoms'->>0);

  select coalesce(max(right(btrim(code),6)::bigint),0) into base_serial from tj_preview.tj_items
    where btrim(code) ~ '^[0-9]{13}$' and left(btrim(code),7) = cat;

  -- 契约样例 + 预留号递增
  a := tj_preview.tj_gr_api('item_request_save', jsonb_build_object('request_id','dry-1','category',cat,'name','  zz dryrun   trial one ','uom','UNIT','cost','12.35','sp1','17.00','supplier_code',sup,'supplier_tag','unig'));
  if a->>'item_code' <> cat || lpad((base_serial+1)::text,6,'0') then raise exception 'FAIL serial1 %', a; end if;
  if a->>'description' <> 'ZZ DRYRUN TRIAL ONE ''UNIG''' or a->>'cost' <> '12.35' or a->>'sp1' <> '17' or a->>'status' <> 'reserved' then raise exception 'FAIL row %', a; end if;
  if not exists (select 1 from tj_preview.tj_supplier_tags where supplier_code=sup and tag='UNIG' and source='staff') then raise exception 'FAIL tag remembered'; end if;
  -- 同 request_id 重放
  b := tj_preview.tj_gr_api('item_request_save', jsonb_build_object('request_id','dry-1','category',cat,'name','  zz dryrun   trial one ','uom','UNIT','cost','12.35','sp1','17.00','supplier_code',sup,'supplier_tag','unig'));
  if b <> a then raise exception 'FAIL replay'; end if;
  -- 店员自己写了 'UNIG' → 不重复；已有对照时忽略传入小名
  b := tj_preview.tj_gr_api('item_request_save', jsonb_build_object('request_id','dry-2','category',cat,'name','zz dryrun trial two ''unig''','uom','UNIT','cost','1','sp1','2','supplier_code',sup,'supplier_tag','OTHER'));
  if b->>'description' <> 'ZZ DRYRUN TRIAL TWO ''UNIG''' or b->>'item_code' <> cat || lpad((base_serial+2)::text,6,'0') then raise exception 'FAIL serial2 %', b; end if;

  -- 并发锁：本事务持有该类别与品名的 advisory xact lock
  select count(*) into n from pg_locks l, (select hashtextextended('tj_item_code:'||cat,0) k) h
   where l.locktype='advisory' and l.pid=pg_backend_pid() and l.objsubid=1
     and ((l.classid::bigint << 32) | l.objid::bigint) = h.k;
  if n <> 1 then raise exception 'FAIL category lock %', n; end if;
  select count(*) into n from pg_locks l, (select hashtextextended('tj_item_name:ZZ DRYRUN TRIAL ONE ''UNIG''',0) k) h
   where l.locktype='advisory' and l.pid=pg_backend_pid() and ((l.classid::bigint << 32) | l.objid::bigint) = h.k;
  if n <> 1 then raise exception 'FAIL name lock %', n; end if;

  -- 拒绝类
  declare
    cases jsonb := jsonb_build_array(
      jsonb_build_object('want','GR_ITEM_DUPLICATE','d', jsonb_build_object('name','ZZ Dryrun Trial One')),
      jsonb_build_object('want','GR_ITEM_DUPLICATE','d', jsonb_build_object('name','zz dryrun trial one', 'category', cat2)),
      jsonb_build_object('want','GR_ITEM_NAME_TOO_LONG','d', jsonb_build_object('name', repeat('A', 44))),
      jsonb_build_object('want','GR_ITEM_BELOW_COST','d', jsonb_build_object('cost','12.35','sp1','12.39')),
      jsonb_build_object('want','GR_VALIDATION','d', jsonb_build_object('name','中文品名')),
      jsonb_build_object('want','GR_VALIDATION','d', jsonb_build_object('category','1111000')),
      jsonb_build_object('want','GR_VALIDATION','d', jsonb_build_object('cost','0')),
      jsonb_build_object('want','GR_VALIDATION','d', jsonb_build_object('cost', 12.35)),
      jsonb_build_object('want','GR_VALIDATION','d', jsonb_build_object('cost','9999.91','sp1','20000')),
      jsonb_build_object('want','GR_INVALID_DECIMAL','d', jsonb_build_object('sp1','-1')),
      jsonb_build_object('want','GR_VALIDATION','d', jsonb_build_object('uom','NOSUCHUOM')),
      jsonb_build_object('want','GR_VALIDATION','d', jsonb_build_object('supplier_code','NOSUCH')),
      jsonb_build_object('want','GR_VALIDATION','d', jsonb_build_object('name',' ''UNIG'' ')),
      jsonb_build_object('want','GR_IDEMPOTENCY_CONFLICT','d', jsonb_build_object('request_id','dry-1','name','something else'))
    );
    k jsonb; i int := 0;
  begin
    for k in select value from jsonb_array_elements(cases) loop
      i := i + 1; err := null;
      begin
        perform tj_preview.tj_gr_api('item_request_save', jsonb_build_object('request_id','dry-bad-'||i,'category',cat,'name','zz dryrun bad '||i,'uom','UNIT','cost','1','sp1','2','supplier_code',sup) || (k->'d'));
      exception when others then err := sqlerrm::jsonb->>'code';
      end;
      if err is distinct from k->>'want' then raise exception 'FAIL reject case % got % want %', i, err, k->>'want'; end if;
    end loop;
    out := out || jsonb_build_object('reject_cases', i);
  end;
  -- 重复带回已有货号；50 字刚好放行；亏本勾了确认放行
  begin
    perform tj_preview.tj_gr_api('item_request_save', jsonb_build_object('request_id','dry-dup','category',cat,'name','ZZ DRYRUN TRIAL ONE','uom','UNIT','cost','1','sp1','2','supplier_code',sup));
    raise exception 'FAIL dup';
  exception when others then
    if sqlerrm::jsonb->'detail'->>'item_code' is distinct from a->>'item_code' then raise exception 'FAIL dup code %', sqlerrm; end if;
  end;
  c := tj_preview.tj_gr_api('item_request_save', jsonb_build_object('request_id','dry-50','category',cat,'name',repeat('Q',43),'uom','UNIT','cost','12.35','sp1','1','allow_below_cost',true,'supplier_code',sup));
  if length(c->>'description') <> 50 then raise exception 'FAIL len50 %', c; end if;

  -- 角色：staff 不能 result / for_po
  foreach procedure_name in array array['item_request_result','item_request_for_po'] loop
    err := null;
    begin perform tj_preview.tj_gr_api(procedure_name, jsonb_build_object('id', a->>'id','item_code',a->>'item_code','status','created','po_id','PO-000001'));
    exception when others then err := sqlerrm::jsonb->>'code'; end;
    if err is distinct from 'GR_FORBIDDEN' then raise exception 'FAIL staff % %', procedure_name, err; end if;
  end loop;

  -- 取消限制：进了采购单的不能取消
  -- 直接插一张测试单并指定 po_seq（OVERRIDING SYSTEM VALUE）：事务回滚不退序列，用 po_save 会让正式单号跳号
  insert into tj_preview.tj_po_headers (po_seq, supplier_code, supplier_name, status, po_type, created_by)
    overriding system value values (990001, sup, 'DRYRUN', 'confirmed', 'standard', 'dry')
    returning id, po_id into hid, procedure_name;
  insert into tj_preview.tj_po_lines (po_header_id, line_no, item_code, description, uom, qty, unit_price)
    values (hid, 1, a->>'item_code', a->>'description', 'UNIT', 2, 12.35);
  err := null;
  begin perform tj_preview.tj_gr_api('item_request_cancel', jsonb_build_object('id', a->>'id'));
  exception when others then err := sqlerrm::jsonb->>'code'; end;
  if err is distinct from 'GR_STATE' then raise exception 'FAIL cancel used %', err; end if;
  r := tj_preview.tj_gr_api('item_request_cancel', jsonb_build_object('id', b->>'id'));
  if r->>'status' <> 'cancelled' then raise exception 'FAIL cancel'; end if;
  -- 取消的货号永不复用：取消最后一个号，再建要跳到下一个
  perform tj_preview.tj_gr_api('item_request_cancel', jsonb_build_object('id', c->>'id'));
  r := tj_preview.tj_gr_api('item_request_save', jsonb_build_object('request_id','dry-noreuse','category',cat,'name','zz dryrun after cancel','uom','UNIT','cost','1','sp1','2','supplier_code',sup));
  if r->>'item_code' <> cat || lpad((base_serial+4)::text,6,'0') then raise exception 'FAIL reuse %', r; end if;
  err := null;
  begin perform tj_preview.tj_gr_api('item_request_cancel', jsonb_build_object('id', b->>'id'));
  exception when others then err := sqlerrm::jsonb->>'code'; end;
  if err is distinct from 'GR_STATE' then raise exception 'FAIL double cancel %', err; end if;
  r := tj_preview.tj_gr_api('item_request_list', '{"limit":10}');
  if not exists (select 1 from jsonb_array_elements(r->'items') x where x->>'id' = a->>'id' and x->'po_ids' ? procedure_name and x->>'created_at' is not null)
  then raise exception 'FAIL list %', r; end if;

  -- executor
  perform set_config('request.jwt.claim.sub', exec_::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', exec_, 'role', 'authenticated')::text, true);
  m := tj_preview.tj_gr_api('session', '{}');
  if (m->'can'->>'item_request_save')::boolean or not (m->'can'->>'item_request_result')::boolean or not (m->'can'->>'item_request_for_po')::boolean then raise exception 'FAIL session.can exec'; end if;
  err := null;
  begin perform tj_preview.tj_gr_api('item_request_save', '{}');
  exception when others then err := sqlerrm::jsonb->>'code'; end;
  if err is distinct from 'GR_FORBIDDEN' then raise exception 'FAIL exec save %', err; end if;
  r := tj_preview.tj_gr_api('item_request_for_po', jsonb_build_object('po_id', procedure_name));
  if jsonb_array_length(r->'items') <> 1 or r->'items'->0->>'id' <> a->>'id' or r->'items'->0->>'category' <> cat then raise exception 'FAIL for_po %', r; end if;
  if exists (select 1 from tj_preview.tj_items where code = a->>'item_code') then raise exception 'FAIL early item'; end if;
  r := tj_preview.tj_gr_api('item_request_result', jsonb_build_object('id',a->>'id','item_code',a->>'item_code','status','needs_review','reason','x'));
  if r->>'status' <> 'needs_review' then raise exception 'FAIL nr'; end if;
  r := tj_preview.tj_gr_api('item_request_result', jsonb_build_object('id',a->>'id','item_code',a->>'item_code','status','created','evidence',jsonb_build_object('k',1)));
  r := tj_preview.tj_gr_api('item_request_result', jsonb_build_object('id',a->>'id','item_code',a->>'item_code','status','created'));
  select count(*) into n from tj_preview.tj_items where code = a->>'item_code' and description = a->>'description' and uom='UNIT' and cost = 12.35 and selling_price = 21.3;
  if r->>'status' <> 'created' or n <> 1 then raise exception 'FAIL created % %', r, n; end if;
  err := null;
  begin perform tj_preview.tj_gr_api('item_request_result', jsonb_build_object('id',a->>'id','item_code',a->>'item_code','status','needs_review'));
  exception when others then err := sqlerrm::jsonb->>'code'; end;
  if err is distinct from 'GR_STATE' then raise exception 'FAIL revert %', err; end if;
  r := tj_preview.tj_gr_api('item_request_for_po', jsonb_build_object('po_id', procedure_name));
  if r->'items'->0->>'status' <> 'created' then raise exception 'FAIL for_po created'; end if;

  -- 权限面
  select count(*) into n from pg_proc p where p.pronamespace='tj_preview'::regnamespace and p.proname like 'tj\_gr\_item%'
    and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'));
  if n <> 0 then raise exception 'FAIL helper exposed %', n; end if;
  select count(*) into n from unnest(array['tj_item_requests','tj_item_categories','tj_supplier_tags']) t
   where has_table_privilege('authenticated', 'tj_preview.'||t, 'insert,update,delete') or has_table_privilege('anon','tj_preview.'||t,'select')
      or not has_table_privilege('authenticated','tj_preview.'||t,'select');
  if n <> 0 then raise exception 'FAIL table grants %', n; end if;

  raise exception 'DRYRUN_RESULT %', out || jsonb_build_object('ok', true, 'first_code', a->>'item_code', 'po', procedure_name);
end
$dry$;
