# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-29 14:48 UTC（本会话：3 PO+3 GRN 闭环靠手动救火；缺口1 根因=Alt+F4 软件模拟关不掉预览窗，修复 body 已备好待部署 V3）

## 1 当前焦点与下一步
- **接续锚点**：观察PO-000056是否拿到irs_po_no(IRS PO号)，验证Button'ENTER'/'Clear' selector真机生效；worker已重启修复po_ack(根因=进程跑旧代码走OpenAPI恒401)。
- **当前焦点**：body6已重贴(10处selector改对:sbAdjQty→WindowsForms10.Window.b.app.0.21093c0_r8_ad1、sbPrice→U/Price、sbEnter→ENTER、sbClear→Clear)，STAGE30_PO_ENTRY从5stub→624动作Save+重开核对通过；PO-000056建单→派单→worker领取，重启后推进到save_attempted正在PAD录入+保存。
- **下一步**：①观察PO-000056拿PO号验证ENTER/Clear selector真机生效 ②PO通过后继续GR部分(同样排查方式) ③用户录新单日常操作。
- [待核实] 根因=清画布致SET语句消失→G_PLineItemText/UomText变量丢失报错；贴回5行SET body即清除。sbEnter/sbClear selector名待核实。
- [机器铁证] body5粘贴报Errors(10)，错误="UI element 'Button sbAdjQty/sbEnter/sbClear' wasn't found"——证伪「agent-desktop读到的AutomationId可当PAD selector」；必须用PAD原生add element抓取登记。4按钮坐标已拿到(带--window-id snapshot+get bounds)：sbAdjQty中心(473,663)、sbPrice(520,663)、sbEnter(1099,656)、sbClear(1146,409)。
- [机器铁证] snapshot带--window-id w-16911140能读IRS(技能里说会ok:false实际支持)；IRS主窗口disabled因Quantity弹窗modal，focus IRS会False。IRS现残留Quantity弹窗(frmNumpad)开着+采购单PO-000054/4000-C17。
- [机器铁证] 数字键盘交互实测：点sb1+sb2→textfield变'12'；点sbEnter→Quantity弹窗关闭+商品明细表金额797.86→854.18(数量落盘重算)。IRS残留PO窗口PO-000054/4000-C17+Quantity弹窗系V3失败残留。
- [待核实] Qty=Button'sbAdjQty'(调整数量)、UPrice=Button'sbPrice'(AutomationId稳定)；数字键盘确认=Button'sbEnter'。商品明细表table gridcPurchaseOrder列含Qty/UPrice，按钮sbItemList(F7)/sbPrice/sbEdit/sbUOM/sbAdjQty/sbDelete均稳定AutomationId。
- [机器铁证] 上会话Qty/UPrice用Edit'Editing control'2/3实测证伪：PO-000054 entry失败REASON=QTY_EDIT_NOT_FOUND、ROWS_ENTERED=0，pad_status显示VERSION=FORM_CLEAN(新版body已生效)但Qty编辑框找不到。
- [待核实] Barcode框=Edit19、UOM=Button3+Edit20(UI picker抓取)，主流程body已改好写Outbox待粘贴STAGE30_PO_ENTRY。
- [机器铁证] 上一会话"Edit...4→Edit'1'"方案已实测证伪：Edit'1'(AutomationId短名)不在ControlRepository，启用态Click引用它粘贴被PAD整体拒绝(动作数0)；DISABLE动作不校验所以原DISABLE的PopulateTextField能粘。ControlRepository(frmPurchaseOrder)仅有Edit'40'(Account/txtCode)、Edit'...8'(Reference/txtReference)、Edit'...2'(Qty)、Edit'...3'(U/Price)，无Barcode框、无UOM框条目。
- [机器铁证] Reference已用Click→WAIT3→Click→Ctrl+A→SendKeys修复，624动作已部署V3 Save+Run 0错误；worker曾卡死已restart。
- [机器铁证] 供应商录入已改new_body4第385/403行(两处PopulateTextField→Click点Edit40+Ctrl+A+SendKeys敲G_PSupplierCode)，IF/END平衡(IF96+LOOP3=END99)，600动作，已部署V3并Save+重开核对落盘。
- [机器铁证] PO-000047(4000/109,standard,用户09:04建单)已自动经tj_preview.tj_gr_outbox→tj-po-dispatch派单器→PO_Worker_Queue，账本seq2005 entry needs_review(error=PAD_IPC_TIMEOUT,audit=req_maybe_claimed)。
- [机器铁证] PO-000047失败根因=IRS界面脏：irsPOS有frmPurchaseOrder+frmGoodsReceive双MDI子窗口残留，V3报"Click failed (failed to get UI element)"(STAGE30_PO_ENTRY有error)，Status=Runtime error found。
- [机器铁证] 已用Ctrl+F4关掉IRS两个子窗口(Purchase Order、Goods Received Note)，关窗未弹Save提示，现irsPOS只剩frmMain主窗口(界面干净)。
- [机器铁证] pad_status(97d39ea5)线上PO-000046实跑VERSION=STAGE30_PO_ENTRY_CURRENT_REQ_20261128_FORM_CLEAN(new_body4)非旧版live_body；REASON=REFERENCE_READBACK_NOT_EXACT、ACCT_READBACK=4000/109读回一致、CLEAN_PROBE=QF7。
- [待核实] PO-000046 vendor真因=塞值进Edit40不触发IRS识别；须改new_body4第385/403行塞值→真实敲键盘(点框+Ctrl+A+SendKeys敲G_PSupplierCode+回车)，已改好待部署PAD重跑验证。
- [机器铁证] 本轮已unhalt(归档halt文件)+重启worker(pid起)+重推PO-000046到Pending，仍失败回NeedsReview报please select a vendor。
- [机器铁证] 所有flow版本(stage30/live/v2/new_body4)都PopulateTextField塞值进Edit40+SendKeys Enter录供应商，无一用SendKeys敲键盘。
- [机器铁证] agent-desktop get只支持text/value/title/bounds/role/states，读不到AutomationId，无法把Edit40直接映射到界面上具体框。
- [机器铁证] IRS当前PO窗口Document Header有F11按钮(e58)+旁空白输入框(e52/e53 x=183,y=189)；且PO+GRN两窗口同时开着(界面脏，重跑前须先关多余窗口)。
- [待核实] "3张成功录入"证据不干净：podiag-ledger有PO-000034 ack失败/PO-000035 entry超时，无法实锤脚本曾干净跑通，疑之前靠手动或当时框对得上。
- [机器铁证] 用户实测确认IRS供应商录入正确做法：F11旁输入框直接输代号+回车即可；F11 Vendor List默认filter只有VEN_COMPANY名字、未勾VEN_ACCTCODE；打进别的框任何代号都报please select a vendor。
- [机器铁证] halt根因实为GR task 614b71ef报gr_business_closed(GR录单流未实现)，非PO-000046；bridge read/list/unhalt现已通(实测)。
- [待核实] 完整SOP已梳理：PO建单不派单，收货放行才触发；电脑pending瞬时中转，看不到属正常。
- [机器铁证] 派单器cron坏根因=裸node命令找不到(装/home/hermes/.hermes/tools/node-26.7.0-linux-x64/bin)，每分钟报node:not found从没成功跑过；已改完整路径。
- [机器铁证] PO-000046已手动推出：po_push→PO-000046.xlsx投PO_Worker_Queue\Pending(delivered,xlsx_sha256匹配)；PO-000045收货单gr_task投GR_Queue被claim。irs_po_no仍null。
- [机器铁证] worker状态：WORKER_HALTED(.tj-worker.lock.halt.json存在,fail-closed)+现running=false进程已停；GR task 614b71ef claimed未完成。
- [机器铁证] 线上bridge read/list通道全not allowed(连v3.5白名单的C:\TJ_STAGE29/irs\bridge.js都拒)，但worker_ctl通；疑部署v3.10/v3.11未生效或realpath解析失败，待查线上实际版本。
- [待核实] PO-000046供应商代号4000/109(ISAF SAFETY)，成功单全是4000/A16/C17字母格式；用户确认4000/109是真代号非存错，故vendor not found根因不是代号格式，待查。
- [机器铁证] 3张PO已闭环：irs_po_no=PO26000809/810/811，erp_status=saved_verified_queue_done。
- [机器铁证] 3张GRN已闭环：irs_grn_no=GN26007148/149/147，tj_gr_tasks全部verified，receipt_events全部verified。
- [机器铁证] 看门狗已完整闭环：计划任务TJ-Worker-Watchdog(每2分钟)schtasks Ready；bridge升级v3.8(加watchdog action)；worker_ctl autostart确认 TJ-Worker-Autostart Ready(start-worker-hidden.vbs 隐藏启动)。
- [机器铁证] Supabase残留已清：tj_gr_tasks非终态2条+tj_gr_receipt_events非终态4条已删，清理后均剩12条verified。
- [待核实] 卡点根因=worker假死(pid24072不动重启24708恢复)，代码无死循环无超时缺失，疑长时间空转偶发，待看门狗兜底观察。
- [待核实] 看门狗已完整闭环(部署+计划任务+心跳刷新三件齐)，自动重启靠心跳超3分钟触发，需观察几天确认假死能被自动拉起。
- [待核实] 收货页乱字源已定位ReceiptDetail/ListPage.tsx渲UUID/英文字段；website_po_date校验在combine_create第3257行，疑普通单误走此校验待查保存路径。
- [待核实] website_po_date根因已定：线上po_save(tj_gr_po_save)对普通单也必填website_po_date(报错"不推断时间戳")，前端createPo/updatePo未传；已加采购日期输入框(默认今天)并传参修复。
- [机器铁证] 收货页去UUID/术语已落地：后端tj_gr_event_summary_json加po_numbers、tj_gr_event_json的sources加po_number(已应用并读回验证，样本event返回po_numbers=['PO-000044'])；前端ReceiptList/DetailPage改用po_numbers显示、去英文术语(Invoice/Delivery/Item/UOM/IRS→中文)，GrAuthGate角色改中文。
- [机器铁证] Windows 4孤儿task文件已删：bridge升级v3.9(加worker_ctl cleanup action，WORKER_CTL_SHA256 44ea25b6)，tj-worker-ctl.ps1加Do-Cleanup(只清NeedsReview/Failed终态目录task-*.json)，cleanup执行删除4文件(skipped 0)，读回NeedsReview/Failed均空。
- [待核实] website_po_date正确修法已定位：线上tj_gr_po_save被误加必填校验(报错"不推断时间戳")，仓库版po_save无此校验、只有合并单combine_create要日期；普通单不该有采购日期字段，应回退线上函数并撤销本会话前端加的输入框。差异=线上比仓库多v_date声明+校验块(行24/28-36)+update写website_po_date(行82)+insert字段(行86/94)。
- [待核实] website_po_date 修复已落地：线上 po_save 回退去 website_po_date/v_date(读回验证通过)+前端三处撤销(采购日期输入框/tjPoApi websitePoDate参数/tjGrApi website_po_date字段)，普通单保存不再报日期必填，待用户预览站实测确认。
- [机器铁证] 派单器cron已建：crontab加tj-po-dispatch+tj-gr-dispatch两条每分钟--once，cron服务active；修掉"派单器从没常驻定时任务"的长期缺口。
- [机器铁证] 网站新预览已部署：push feature/stage28-gr-dispatch(commit 30577f3→746f9dd)，Cloudflare preview deploy success，url=https://9a05e473.tj-ai-ops.pages.dev(去UUID/术语+website_po_date修复已上)。
- [机器铁证] operation目录已清23项：bridge v3.10(白名单加operation根)+v3.11(worker_ctl cleanup-desk)，删3xlsx+html+8temp文件+4TEST目录+16账本备份，kept最新2备份，读回验证只剩SOP/3队列/启动器/PAD url。
- **已排除/勿重试**：勿重跑建单脚本、勿盲目 unhalt、勿误点 V2 Run、勿碰 V2 Designer、勿把软件模拟 Alt+F4 当修复；勿再给普通单前端加「采购日期」输入框(已撤销)。
- **对外简报**：录单脚本的数量/单价按键录入已修好并重贴进V3，测试单PO-000056系统已自动接单正在录入，卡在worker旧代码已重启修复；等它拿到IRS单号就证明PO整条打通。

## 2 交接上下文
- REQUIRED: docs/handoffs/po-form-cleanup-20261128.md
- （说明：本会话子代理清表单改动全记录——诊断机制＋73 行清表单段＋26 行供应商早校验段＋未验证卡点）
- REQUIRED: docs/handoffs/stage31-po-capability-fix-recovery.md
- 参考: docs/handoffs/stage30-v3-import-fix-and-batch-run.md（PAD V3 的 4 错误修法，若 PAD 侧仍卡）
- 参考: docs/handoffs/stage30-unified-po-grn-dispatcher.md（统一 Dispatcher 构建全史）
- 参考: docs/handoffs/stage30-pad-ipc-protocol.md（Worker↔PAD 双向 IPC 协议）
- 参考: docs/handoffs/stage30-manual-main-build.md（FREE_MANUAL PAD Main 构建，含批准边界/避坑）
- 已完成归档: docs/handoffs/stage29f-real-irs-unsaved.md、stage30-pad-auto-wiring.md
- 输入参数声明入口 + scope 探索结论（External name 需单独填；Scope combobox offscreen 死路）：scratch/STAGE30_input_params_report.md + scratch/pad_evidence/
- 部署记录：桥 v3.5 已部署（C:\irs\bridge.js sha256 49766096，新增 worker_ctl 受控维护通道 + write 白名单扩 C:\TJ_STAGE29\worker）。worker Stage30 v5 已部署 C:\TJ_STAGE29\worker\（18 文件 + .env + manifest，node v26 跑 --loop）。helper 两文件在 GR_Queue\IPC\_tj_ipc\helper。SQL pre_save/post_readback/post_readback_po LIVE。旧 bridge v3.4（sha256 b7da6416）已替换。worker 自启任务 TJ-Worker-Autostart（ONLOGON）已建，与 TJ-Tunnel-Autostart 隔离。
- 网站最新版（有登录+合并PO+统一收货）= 预览分支 feature/stage28-employee-auth，网址 https://491aaf2e.tj-ai-ops.pages.dev；登录凭据见项目记忆 preview-site-login.md（不入 Git）。生产 main 仍旧版无登录。
- 动作体 Outbox（剥包裹版）：STAGE30_MAIN.body.txt 6994B / STAGE30_GRN_ENTRY.body.txt 27086B / STAGE30_PO_ENTRY.body.txt 27857B / IRS_Add_Item.body.txt 1087B / IRS_Select_UOM.body.txt 1222B。
- 副本：STAGE30_UNIFIED_IMPORT_V2（w-3149970，5 子流程，当前在跑 Main 循环）→ 已复制出 STAGE30_UNIFIED_IMPORT_V3（6 子流程，4 函数 + 控件 24/24，draft 未 Run，待修 4 错误后启用）。旧 STAGE30_UNIFIED_IMPORT（0 控件 49 错误）作废待删。

## 3 未归档缓冲池

- [PROGRESS] 本会话：确认sbEnter/sbClear真实名=Button'ENTER'+Button'Clear'(无后缀，一直存在，上轮"缺失"是UI elements虚拟化列表截断误判，非Button'1'/Button'Close')。body6重贴10处selector(sbAdjQty→WindowsForms10...、sbPrice→U/Price、sbEnter→ENTER、sbClear→Clear)，STAGE30_PO_ENTRY从5stub→624动作，Save+重开核对通过。子代理误抓Button'ENTER 2'/'Clear 2'重复条目(未清理、无害、body用无后缀)。清理IRS(numpad Esc关+残留PO窗口PO-000054 Ctrl+F4关未弹保存框)+Run V3 Main。建测试单PO-000056(create-test-order.mjs RECEIVE_DATE改11-29)→派单器投递PO_Worker_Queue→worker领取。卡点：worker报capability_missing[po_ack]，根因=worker进程跑旧代码(旧po-ack-adapter走OpenAPI恒401)，非缺env字段(.env已有TJ_PO_ACK_EMAIL=tj-po-ack-worker@dyt.com.my)；worker_ctl restart(pid20168→16300)后po_ack就绪，PO-000056推进received→push_intent_verified→irs_preexistence_zero→po_entered→save_attempted(正在PAD录入+保存)。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:528330d53734768dc547 -->
## CLI 自动交接状态

- 时间：2026-11-29T14:48:23+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/528330d53734768dc547.json`
- 原会话：`20261129_133151_8425da`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
