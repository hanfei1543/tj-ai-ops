-- 03_one_time_remediation.sql —— 当前单（PO-000066 / 064 / 065 + GR-20261203-d0edf1e7）收尾
-- 状态：DRAFT，未执行。先跑 04_precheck.sql 且全部符合预期，再按 README 的顺序执行。
--
-- 本文件只做两件事（不碰收货事件、不碰 066、不推 IRS）：
--   1) 把 064/065 两条已 dispatched 的 po_push 标记为 superseded（留痕，不删历史证据）；
--   2) 写审计：说明它们被合并单 066 取代，禁止再派。
-- 之后的 real work（066 推送 / 映射 / GR 任务）由 01 的新函数 + 正常 release 流程完成，
-- 不在本文件里伪造。
--
-- 为什么是 superseded 而不是 cancelled：
--   这两条确实已投递到 Windows（push_intent=delivered），只是 PAD 录入失败（未保存）。
--   把投递事实说成 cancelled 会篡改证据；superseded 只表示「被合并单取代，不再使用」。

begin;

-- 0) 断言：这两行必须仍是 dispatched，且 066 必须已批准冻结；
--    任何不符 -> 主动 raise（整笔回滚），避免在错误前提上改数据。
do $$
declare
  v_n int;
  v_combined_ok boolean;
begin
  select count(*) into v_n
  from tj_preview.tj_gr_outbox
  where id in ('8e44cecc-974e-429b-9649-e7dd03b6d021',
               'e0d5e5b6-500a-484e-af74-9fcc15bf960f')
    and kind = 'po_push' and status = 'dispatched';
  if v_n <> 2 then
    raise exception '预检失败：064/065 的 po_push 不是 2 条 dispatched（实际 %）', v_n;
  end if;

  select (status = 'confirmed' and frozen and approved_at is not null and source_sha256 is not null)
    into v_combined_ok
  from tj_preview.tj_po_headers where po_id = 'PO-000066';
  if v_combined_ok is not true then
    raise exception '预检失败：PO-000066 不是已批准冻结的合并单';
  end if;

  if exists (select 1 from tj_preview.tj_gr_outbox
             where kind = 'po_push'
               and po_header_id = '9743b7ab-8ac4-4e7a-9e55-5ebe01e69d09'
               and status in ('pending','dispatched')) then
    raise exception '预检失败：PO-000066 已有 active po_push，先核对再执行';
  end if;
end $$;

-- 1) 标记 superseded（保留 dispatched_at / request_id / payload 原样）
update tj_preview.tj_gr_outbox
   set status = 'superseded',
       updated_at = now()
 where id in ('8e44cecc-974e-429b-9649-e7dd03b6d021',
              'e0d5e5b6-500a-484e-af74-9fcc15bf960f')
   and kind = 'po_push'
   and status = 'dispatched';

-- 2) 审计：来源单推送被合并单取代（actor 取 066 的批准人）
insert into tj_preview.tj_gr_audit (actor, action, entity, entity_id, detail)
select h.approved_by::uuid,
       'po_push_superseded_by_combined',
       'po_header',
       h.id::text,
       pg_catalog.jsonb_build_object(
         'combined_po_id', 'PO-000066',
         'combined_po_header_id', '9743b7ab-8ac4-4e7a-9e55-5ebe01e69d09',
         'superseded_outbox_ids', pg_catalog.jsonb_build_array(
           '8e44cecc-974e-429b-9649-e7dd03b6d021',
           'e0d5e5b6-500a-484e-af74-9fcc15bf960f'),
         'reason', 'source PO must not be pushed separately; IRS records combined PO only',
         'windows_state', 'entry needs_review (PAD evidence missing, skip_safe=true), no IRS document'
       )
from tj_preview.tj_po_headers h
where h.po_id = 'PO-000066';

commit;

-- 执行后核对（应看到：2 行 superseded；066 仍无 po_push；064/065 仍 combined）
select po_header_id, status, dispatched_at, updated_at
from tj_preview.tj_gr_outbox
where id in ('8e44cecc-974e-429b-9649-e7dd03b6d021',
             'e0d5e5b6-500a-484e-af74-9fcc15bf960f');

-- 备注（不执行）：064/065 的 tj_po_push_intents 保持 state='delivered'。
--   delivered 是「文件已到 Windows」的历史事实；PAD 失败在 Windows 本地账本里，
--   不应把服务端投递证据改成 failed/needs_review。
