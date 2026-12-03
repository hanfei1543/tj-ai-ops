// IRS POS agent-desktop 桥 v3.12（v3.11 + irs_user 只读通道，读 IRS 主窗口标题判断当前登录账户）—— 监听 127.0.0.1:9000。
// 相比 v3.1 的改动（安全收窄）：
//   1. read/list 加只读白名单（原先无白名单，任意路径可读可列）。
//   2. write 的 inAllow 改用 realpath 解析（防 Junction/符号链接穿越白名单）。
//   3. args 加子命令白名单，禁用 launch 等可执行任意 exe / 读任意文件的入口。
// 本文件是「候选补丁」，不替换 C:\irs\bridge.js，须经用户批准才部署。
//
// 四种 POST（协议不变）：
//   {"args":["snapshot","--app","irsPOS.exe","-i"]}  -> 执行 agent-desktop，回传 JSON（子命令白名单）
//   {"read":"C:\\path\\file.txt"}                      -> 读文件（只读白名单）
//   {"list":"C:\\path"}                                -> 列目录（只读白名单）
//   {"write":{"path":"C:\\...\\x.xlsx","b64":"..."}}   -> 写文件（write 白名单 + realpath）
const http = require('http');
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.BRIDGE_PORT || 9000; // 隔离端口演练可经 BRIDGE_PORT 覆盖；生产默认 9000
const LOG = 'C:\\irs\\bridge.log';
const AD = (process.env.APPDATA || 'C:\\Users\\Administrator\\AppData\\Roaming') + '\\npm\\agent-desktop.cmd';

// ---- write 白名单：只允许写到这些目录（目录本身或其子目录）。----
// PO/GR Pending 保留（含 GR_Queue 字符串，兼容 verify-deploy.ps1）；新增 Downloads 专用 Outbox。
const WRITE_ALLOW = [
  'C:\\Users\\Administrator\\Desktop\\operation\\PO_Queue\\Pending',
  'C:\\Users\\Administrator\\Desktop\\operation\\PO_Worker_Queue\\Pending',
  'C:\\Users\\Administrator\\Desktop\\operation\\GR_Queue\\Pending',
  'C:\\Users\\Administrator\\Downloads\\TJ-Hermes-Exchange\\Outbox',
  'C:\\Users\\Administrator\\Desktop\\operation\\GR_Queue\\IPC\\_tj_ipc',
  'C:\\TJ_STAGE29\\tj-worker-ctl.ps1',
  'C:\\TJ_STAGE29\\worker',
];
const MAX_WRITE_BYTES = 20 * 1024 * 1024; // 20MB 上限
const MAX_READ_BYTES = 100 * 1024 * 1024;

// ---- read/list 只读白名单（目录级）。----
// %TEMP% 在目标会话实际解析为 C:\Users\Administrator\AppData\Local\Temp。
function defaultTempDir() {
  return process.env.TEMP || process.env.TMP || 'C:\\Users\\Administrator\\AppData\\Local\\Temp';
}
function buildReadListAllow(tempDir) {
  return [
    'C:\\Users\\Administrator\\Downloads',                                   // A.1：整个 Downloads 只读
    'C:\\TJ_STAGE29',                                                       // A.2：PAD/SQL/Stage29 诊断证据
    'C:\\Users\\Administrator\\Desktop\\operation',                     // A.2：operation 根目录（只读列目录，供清理盘点）
    'C:\\Users\\Administrator\\Desktop\\operation\\GR_Queue',               // A.2：GR 任务/账本/状态
    'C:\\Users\\Administrator\\Desktop\\operation\\PO_Queue',               // A.2：PO 队列/日志
    path.join(tempDir || defaultTempDir(), 'TJ_STAGE29FG_ReadOnly'),        // A.2：SQL 报告
  ];
}
// read 精确文件白名单（文件级，目录级之外的补充；不放整个 C:\irs，避免暴露 IRS 程序目录）。
const READ_FILE_ALLOW = [
  'C:\\irs\\bridge.log',
  'C:\\irs\\bridge.js',
  'C:\\irs\\start.bat',
];

// ---- args 子命令白名单（档一：禁 launch 等执行入口）。----
// 放行 agent-desktop 的窗口读取/定位/UI 操作/窗口管理/元命令。
// 排除（可执行任意 exe 或读任意内容，会让 read 白名单失效）：launch、open-system-surface、
//   clipboard-get/set/clear（剪贴板读写）、batch（可嵌套 launch）、mcp、trace、session、cursor-overlay。
const ARGS_ALLOW = [
  // 只读侦察
  'version', 'status', 'permissions', 'help', 'skills',
  'snapshot', 'find', 'screenshot', 'get', 'is',
  'list-windows', 'list-displays', 'list-apps', 'list-surfaces',
  'list-notifications', 'dismiss-notification', 'dismiss-all-notifications', 'notification-action',
  // UI 操作（语义）
  'click', 'double-click', 'triple-click', 'right-click', 'type', 'set-value', 'clear',
  'focus', 'select', 'toggle', 'check', 'uncheck', 'expand', 'collapse',
  'scroll', 'scroll-to', 'press', 'key-down', 'key-up',
  // UI 操作（物理键鼠）
  'hover', 'drag', 'mouse-move', 'mouse-click', 'mouse-down', 'mouse-up', 'mouse-wheel',
  // 窗口管理
  'focus-window', 'resize-window', 'move-window', 'minimize', 'maximize', 'restore', 'close-app', 'wait',
];

// ---- 受控 PAD Run URL 触发通道（Stage30）：只允许白名单 flow 名，执行官方 Run URL。----
// args ["pad_run", <flowName>] 或 ["pad_run", <flowName>, <runId>]
// 触发 = Start-Process ms-powerautomate:/console/flow/run?workflowName=...&runId=...；
// ok:true 仅表示 URL 请求已发出，不等于 flow 已运行（运行证明须另查 PAD Runs 日志或 flow 自写日志）。
const PAD_RUN_FLOW_ALLOW = [
  'STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED',
  'TJ_STAGE29_PAD_PING',
];
function makeRunId() {
  try { return crypto.randomUUID(); } catch (e) {
    return 'run-' + Date.now() + '-' + Math.random().toString(16).slice(2, 10);
  }
}

// 受控部署通道（档二最小执行入口）：仅允许部署 C:\TJ_STAGE29 下的新 bridge 到 C:\irs\bridge.js。
// deploy-bridge.ps1 路径固定 + SHA256 固定，参数只允许 -NewBridge（须在 C:\TJ_STAGE29）+ -Port 9000。
const DEPLOY_SCRIPT = 'C:\\TJ_STAGE29\\deploy-bridge.ps1';
const DEPLOY_SCRIPT_SHA256 = '67a14b185b1290655e5cc8e918d83082be808e5b68f38aa52d9d41b1d7e870ea';

// ---- 受控 SQL 只读查询通道（档二）----
// 固定脚本 + 固定参数 + SHA256 校验 + 参数格式校验；禁任意 SQL / 脚本路径 / 命令行。
//   args ["sql","pre_save","PO26000784"]  -> PRE_SAVE_CHECK（PO 存在/供应商/剩余/历史 GRN/重复风险）
//   args ["sql","post_readback","PO26000784","4000/C17","2"] -> POST_SAVE_READBACK（独立回查新 GRN）
const SQL_SCRIPT_DIR = 'C:\\TJ_STAGE29';
const SQL_SCRIPTS = {
  'pre_save':        { file: 'sql-pre-save-check.ps1', sha256: '6e7a1bc6dd595187ed3d1fc226727b5795db087ca27754b3ba75aef3ea426188' },
  'post_readback':   { file: 'post-save-readback.ps1', sha256: '1e4977cac3fd7e19d95d8100bc6fb3f1bed371c45f137a9f0030d3cefad09509' },
  'post_readback_po': { file: 'post-save-readback-po.ps1', sha256: '6a16cb5d9ecda2226291378257fd4c192a022cf9428258b8f4861784e5017e36' },
};
const SQL_SERVER = '.\\IRS';
const SQL_DB = 'iReliance';
const SQL_OUT = 'C:\\TJ_STAGE29\\sql-result.json'; // 统一输出，bridge 跑完读回

// ---- 受控专用剪贴板写入通道（一次性 STAGE30 导入用；完成后应回滚删除）。----
// 只允许从 Outbox 读文件设剪贴板；文件字节数/SHA256 记录进日志；helper 脚本 SHA256 固定。
const CLIP_SRC_ALLOW = [
  'C:\\Users\\Administrator\\Downloads\\TJ-Hermes-Exchange\\Outbox',
];

// ---- 受控 Worker 维护通道（Stage30）----
// 固定脚本 tj-worker-ctl.ps1（SHA256 固定）+ 子命令白名单；脚本内部路径均为固定项目目录，
// 不接受任意路径/命令，不开放任意 shell/EXE/PowerShell。
const WORKER_CTL_SCRIPT = 'C:\\TJ_STAGE29\\tj-worker-ctl.ps1';
const WORKER_CTL_SHA256 = '994764ffacad45ea5848f68935764843e0f88bd1f9f5bf36fa22654b6f729a68';
const WORKER_CTL_ACTIONS = ['verify', 'deploy', 'start', 'stop', 'restart', 'status', 'logs', 'autostart', 'watchdog', 'rollback', 'cleanup', 'cleanup-desk'];
const CLIP_SCRIPT = 'C:\\TJ_STAGE29\\clip-from-file.ps1';
const CLIP_SCRIPT_SHA256 = 'f0717a961bf612054b5f08cdc389ddb5ff36fbf0c532766df396b95179ef5c8e';
const MAX_CLIP_BYTES = 2 * 1024 * 1024; // 2MB 上限（ControlRepository ~934KB）

// ---- realpath 判定（防 Junction / 符号链接 / 8.3 短路径 / \\?\ 前缀穿越白名单）。----
function realpathOrNull(p) {
  try { return fs.realpathSync(p); } catch (e) { return null; }
}
function normalizeRealPath(p) {
  return String(p).replace(/^\\\\\?\\/, '').replace(/[\\/]+/g, path.sep).toLowerCase();
}
// target 必须已存在且真实路径落在 allowList 内（目录级前缀匹配，文件级精确匹配）。
function realIn(target, allowList) {
  const rp = realpathOrNull(target);
  if (rp == null) return false; // 不存在/无法解析 → fail-closed
  const t = normalizeRealPath(rp);
  for (const d of allowList) {
    const base = realpathOrNull(d);
    if (base == null) continue;
    const b = normalizeRealPath(base);
    if (t === b || t.startsWith(b + path.sep)) return true;
  }
  return false;
}
// write 用父目录 realpath（目标文件可能尚不存在；父目录必须已存在且真实路径在白名单）。
function lexicalIn(target, allowList) {
  const t = normalizeRealPath(path.resolve(target));
  for (const d of allowList) {
    const b = normalizeRealPath(path.resolve(d));
    if (t === b || t.startsWith(b + path.sep)) return true;
  }
  return false;
}
function realInUpTo(target, allowList) {
  let p = path.resolve(target);
  for (;;) {
    if (realpathOrNull(p) != null) {
      return realIn(p, allowList);
    }
    const parent = path.dirname(p);
    if (parent === p) return false;
    p = parent;
  }
}
function writeFileAtomic(target, buf) {
  const wtmp = target + '.part';
  let fd = null;
  let owned = false; // 只有自己独占创建了 .part 才在失败时清理，避免误删并发请求的 .part
  try {
    fd = fs.openSync(wtmp, 'wx'); // wx：已存在（含 symlink）抛 EEXIST，防覆盖/符号链接
    owned = true;
    try { fs.writeSync(fd, buf); } finally { fs.closeSync(fd); fd = null; }
    const rp = realpathOrNull(wtmp);
    if (rp == null || normalizeRealPath(rp) !== normalizeRealPath(wtmp)) {
      throw new Error('temp path hijacked');
    }
    fs.renameSync(wtmp, target);
    owned = false; // rename 成功，.part 已移走
  } finally {
    if (fd != null) { try { fs.closeSync(fd); } catch (_) {} }
    if (owned) { try { fs.unlinkSync(wtmp); } catch (_) {} }
  }
}
// 从 target 往上找第一个「已存在」目录，校验其 realpath == 词法路径（无 Junction/符号链接劫持）。
// 不要求它在 allowList 内（lexicalIn 已保证词法在 allowList）；只防已存在目录被 junction 引到别处。
function noJunctionUpTo(target) {
  let p = path.resolve(target);
  for (;;) {
    const rp = realpathOrNull(p);
    if (rp != null) {
      return normalizeRealPath(rp) === normalizeRealPath(p);
    }
    const parent = path.dirname(p);
    if (parent === p) return false;
    p = parent;
  }
}
function allowArgsSubcommand(sub) {
  return ARGS_ALLOW.indexOf(String(sub || '').toLowerCase()) >= 0;
}
function validatePoNo(s) { return /^PO[0-9]{8}$/.test(String(s || '')); }
function validatePoRef(s) { return /^PO-[0-9]{4,8}$/.test(String(s || '')); }
function validateAcctCode(s) { return /^[A-Za-z0-9/_-]{1,40}$/.test(String(s || '')); }
function sha256File(p) { try { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); } catch (e) { return null; } }

// ---- 日志 / 响应（原样保留）。----
function log(m) { try { fs.appendFileSync(LOG, new Date().toISOString() + ' ' + m + '\n'); } catch (e) {} }
function reply(res, obj) {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

// ---- HTTP server（协议与原版一致，仅加白名单判定）。----
function createServer() {
  return http.createServer(function (req, res) {
    if (req.method !== 'POST') { res.writeHead(405).end('POST only'); return; }
    var body = '';
    req.on('data', function (c) { body += c; if (body.length > 200000000) req.destroy(); });
    req.on('end', function () {
      var cmd;
      try { cmd = JSON.parse(body); } catch (e) { reply(res, { ok: false, error: 'bad json' }); return; }

      if (cmd.write && cmd.write.path) {
        var wp = path.resolve(cmd.write.path); // 归一化 .. / 重复分隔符
        var wb64 = cmd.write.b64 || '';
        // 1) 词法检查（无副作用）：明显越界直接拒，不产生任何目录副作用。
        if (!lexicalIn(wp, WRITE_ALLOW)) {
          log('WRITE DENY ' + wp);
          reply(res, { ok: false, error: 'path not in whitelist' });
          return;
        }
        // 2) 已存在祖先 realpath == 词法（无副作用）：防 Junction/符号链接劫持。
        if (!noJunctionUpTo(path.dirname(wp))) {
          log('WRITE DENY (junction) ' + wp);
          reply(res, { ok: false, error: 'path not in whitelist' });
          return;
        }
        // 3) mkdir 剩余子目录（此时已确认词法 + 真实路径均安全）。
        try { fs.mkdirSync(path.dirname(wp), { recursive: true }); }
        catch (e) { reply(res, { ok: false, error: String(e) }); return; }
        // 4) 独占原子写。
        try {
          var wbuf = Buffer.from(wb64, 'base64');
          if (wbuf.length > MAX_WRITE_BYTES) { reply(res, { ok: false, error: 'file too large' }); return; }
          writeFileAtomic(wp, wbuf);
          log('WRITE ' + wp + ' ' + wbuf.length + 'B');
          reply(res, { ok: true, size: wbuf.length, path: wp });
        } catch (e) { reply(res, { ok: false, error: String(e) }); }
        return;
      }

      if (cmd.read) {
        if (!realIn(cmd.read, buildReadListAllow().concat(READ_FILE_ALLOW))) {
          log('READ DENY ' + cmd.read);
          reply(res, { ok: false, error: 'read path not allowed' });
          return;
        }
        try {
          var buf = fs.readFileSync(cmd.read);
          if (buf.length > MAX_READ_BYTES) { reply(res, { ok: false, error: 'file too large' }); return; }
          reply(res, { ok: true, size: buf.length, b64: buf.toString('base64') });
        } catch (e) { reply(res, { ok: false, error: String(e) }); }
        return;
      }

      if (cmd.list) {
        if (!realIn(cmd.list, buildReadListAllow())) {
          log('LIST DENY ' + cmd.list);
          reply(res, { ok: false, error: 'list path not allowed' });
          return;
        }
        try {
          var names = fs.readdirSync(cmd.list).map(function (n) {
            var st = fs.statSync(path.join(cmd.list, n));
            return { name: n, dir: st.isDirectory(), size: st.size };
          });
          reply(res, { ok: true, entries: names });
        } catch (e) { reply(res, { ok: false, error: String(e) }); }
        return;
      }

      // 受控部署通道：args ["deploy", <C:\TJ_STAGE29 下的新 bridge 路径>]
      if (cmd.args && Array.isArray(cmd.args) && String(cmd.args[0] || '').toLowerCase() === 'deploy') {
        var newBridge = cmd.args[1];
        if (!newBridge || cmd.args.length > 2) {
          reply(res, { ok: false, error: 'deploy: exactly one new-bridge path required' });
          return;
        }
        if (!realIn(newBridge, ['C:\\TJ_STAGE29'])) {
          log('DEPLOY DENY ' + newBridge);
          reply(res, { ok: false, error: 'deploy: new bridge path not allowed' });
          return;
        }
        var dpsSha = null;
        try { dpsSha = crypto.createHash('sha256').update(fs.readFileSync(DEPLOY_SCRIPT)).digest('hex'); } catch (e) {}
        if (dpsSha !== DEPLOY_SCRIPT_SHA256) {
          log('DEPLOY DENY script hash mismatch');
          reply(res, { ok: false, error: 'deploy: deploy-bridge.ps1 hash mismatch' });
          return;
        }
        var psExe = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
        var dc = '\"' + psExe + '\" -NoProfile -ExecutionPolicy Bypass -File \"' + DEPLOY_SCRIPT + '\" -NewBridge \"' + newBridge + '\" -Port 9000';
        log('DEPLOY ' + dc);
        exec(dc, { timeout: 120000, maxBuffer: 200 * 1024 * 1024, windowsHide: true }, function (err, stdout, stderr) {
          reply(res, { ok: !err, code: err ? (err.code || 1) : 0, out: stdout, err: stderr });
          log('DEPLOY DONE code=' + (err ? err.code : 0));
        });
        return;
      }

      // 受控 SQL 只读查询通道：args ["sql", <mode>, ...]
      if (cmd.args && Array.isArray(cmd.args) && String(cmd.args[0] || '').toLowerCase() === 'sql') {
        var sqlMode = String(cmd.args[1] || '').toLowerCase();
        var sc = SQL_SCRIPTS[sqlMode];
        if (!sc) {
          reply(res, { ok: false, error: 'sql: unknown mode (pre_save | post_readback | post_readback_po)' });
          return;
        }
        var sqlScript = path.join(SQL_SCRIPT_DIR, sc.file);
        if (sha256File(sqlScript) !== sc.sha256) {
          log('SQL DENY script hash mismatch ' + sc.file);
          reply(res, { ok: false, error: 'sql: script hash mismatch' });
          return;
        }
        var psExeSql = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
        var psArgs = '';
        if (sqlMode === 'pre_save') {
          if (cmd.args.length !== 3 || !validatePoNo(cmd.args[2])) {
            reply(res, { ok: false, error: 'sql pre_save: require PO number (PO[0-9]{8})' });
            return;
          }
          psArgs = ' -TargetPO "' + cmd.args[2] + '" -OutFile "' + SQL_OUT + '"';
        } else if (sqlMode === 'post_readback') {
          if (cmd.args.length !== 5 || !validatePoNo(cmd.args[2]) || !validateAcctCode(cmd.args[3]) || !/^[0-9]{1,3}$/.test(String(cmd.args[4] || ''))) {
            reply(res, { ok: false, error: 'sql post_readback: require PO (PO[0-9]{8}), ACCT, EXPECTED_LINES (1-999)' });
            return;
          }
          psArgs = ' -ServerInstance "' + SQL_SERVER + '" -Database "' + SQL_DB + '" -PoNo "' + cmd.args[2] + '" -AcctCode "' + cmd.args[3] + '" -ExpectedLineCount ' + cmd.args[4] + ' -OutFile "' + SQL_OUT + '"';
        } else { // post_readback_po
          if (cmd.args.length !== 5 || !validatePoRef(cmd.args[2]) || !validateAcctCode(cmd.args[3]) || !/^[0-9]{1,3}$/.test(String(cmd.args[4] || ''))) {
            reply(res, { ok: false, error: 'sql post_readback_po: require PO_REF (PO-xxxxxx), ACCT, EXPECTED_LINES (1-999)' });
            return;
          }
          psArgs = ' -ServerInstance "' + SQL_SERVER + '" -Database "' + SQL_DB + '" -PoRef "' + cmd.args[2] + '" -AcctCode "' + cmd.args[3] + '" -ExpectedLineCount ' + cmd.args[4] + ' -OutFile "' + SQL_OUT + '"';
        }
        var sqlCmd = '"' + psExeSql + '" -NoProfile -ExecutionPolicy Bypass -File "' + sqlScript + '"' + psArgs;
        log('SQL ' + sqlCmd);
        exec(sqlCmd, { timeout: 60000, maxBuffer: 200 * 1024 * 1024, windowsHide: true }, function (err, stdout, stderr) {
          var sqlResult = null;
          try { sqlResult = JSON.parse(fs.readFileSync(SQL_OUT, 'utf8')); } catch (e) {}
          reply(res, { ok: !err, code: err ? (err.code || 1) : 0, out: stdout, err: stderr, sql_result: sqlResult });
          log('SQL DONE code=' + (err ? err.code : 0));
        });
        return;
      }

      // 受控 PAD Run URL 触发通道：args ["pad_run", <flowName>] 或 ["pad_run", <flowName>, <runId>]
      if (cmd.args && Array.isArray(cmd.args) && String(cmd.args[0] || '').toLowerCase() === 'pad_run') {
        var padFlow = String(cmd.args[1] || '');
        if (PAD_RUN_FLOW_ALLOW.indexOf(padFlow) < 0) {
          log('PAD_RUN DENY ' + padFlow);
          reply(res, { ok: false, error: 'pad_run: flow name not in whitelist' });
          return;
        }
        var padRunId = cmd.args[2] ? String(cmd.args[2]) : makeRunId();
        if (!/^[A-Za-z0-9-]{1,64}$/.test(padRunId)) {
          reply(res, { ok: false, error: 'pad_run: invalid runId' });
          return;
        }
        var padUrl = 'ms-powerautomate:/console/flow/run?workflowName=' + encodeURIComponent(padFlow) + '&runId=' + padRunId;
        var psExePad = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
        var padCmd = '"' + psExePad + '" -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath \'' + padUrl + '\'"';
        log('PAD_RUN ' + padFlow + ' runId=' + padRunId);
        exec(padCmd, { timeout: 30000, maxBuffer: 200 * 1024 * 1024, windowsHide: true }, function (err, stdout, stderr) {
          reply(res, { ok: !err, code: err ? (err.code || 1) : 0, out: stdout, err: stderr, flow_name: padFlow, run_id: padRunId, url: padUrl, note: 'URL launch requested; NOT execution proof' });
          log('PAD_RUN DONE code=' + (err ? err.code : 0) + ' flow=' + padFlow);
        });
        return;
      }

      // 受控 Worker 维护通道：args ["worker_ctl", <action>, <extra>]
      // 固定脚本 tj-worker-ctl.ps1（SHA256 固定）+ 子命令白名单 + 参数格式校验。
      if (cmd.args && Array.isArray(cmd.args) && String(cmd.args[0] || '').toLowerCase() === 'worker_ctl') {
        var wcAction = String(cmd.args[1] || '').toLowerCase();
        if (WORKER_CTL_ACTIONS.indexOf(wcAction) < 0) {
          log('WORKER_CTL DENY ' + wcAction);
          reply(res, { ok: false, error: 'worker_ctl: unknown action (' + WORKER_CTL_ACTIONS.join('|') + ')' });
          return;
        }
        var wcExtra = cmd.args[2] != null ? String(cmd.args[2]) : '';
        if (wcAction === 'logs') {
          if (cmd.args.length > 3 || (wcExtra !== '' && !/^[0-9]{1,4}$/.test(wcExtra))) {
            reply(res, { ok: false, error: 'worker_ctl logs: extra must be line count (1-9999)' });
            return;
          }
        } else {
          if (cmd.args.length > 2) {
            reply(res, { ok: false, error: 'worker_ctl ' + wcAction + ': unexpected extra arg' });
            return;
          }
        }
        var wcSha = null;
        try { wcSha = crypto.createHash('sha256').update(fs.readFileSync(WORKER_CTL_SCRIPT)).digest('hex'); } catch (e) {}
        if (wcSha !== WORKER_CTL_SHA256) {
          log('WORKER_CTL DENY script hash mismatch');
          reply(res, { ok: false, error: 'worker_ctl: tj-worker-ctl.ps1 hash mismatch' });
          return;
        }
        var psExeWc = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
        var wcCmd = '\"' + psExeWc + '\" -NoProfile -ExecutionPolicy Bypass -File \"' + WORKER_CTL_SCRIPT + '\" -Action \"' + wcAction + '\"' + (wcExtra ? ' -Extra \"' + wcExtra + '\"' : '');
        log('WORKER_CTL ' + wcAction + (wcExtra ? ' extra=' + wcExtra : ''));
        exec(wcCmd, { timeout: 90000, maxBuffer: 200 * 1024 * 1024, windowsHide: true }, function (err, stdout, stderr) {
          reply(res, { ok: !err, code: err ? (err.code || 1) : 0, out: stdout, err: stderr });
          log('WORKER_CTL DONE code=' + (err ? err.code : 0) + ' action=' + wcAction);
        });
        return;
      }

      // 受控专用剪贴板写入通道：args ["clip_set", <Outbox 下的文件路径>]
      // 只读固定 helper 脚本读文件->Set-Clipboard；文件 SHA256/字节数记录进日志；无任意命令。
      if (cmd.args && Array.isArray(cmd.args) && String(cmd.args[0] || '').toLowerCase() === 'clip_set') {
        var clipFile = cmd.args[1];
        if (!clipFile || cmd.args.length > 2) {
          reply(res, { ok: false, error: 'clip_set: exactly one source file required' });
          return;
        }
        if (!realIn(clipFile, CLIP_SRC_ALLOW)) {
          log('CLIP_SET DENY ' + clipFile);
          reply(res, { ok: false, error: 'clip_set: source file not in whitelist' });
          return;
        }
        var clipData = null, clipSha = null;
        try { clipData = fs.readFileSync(clipFile); clipSha = crypto.createHash('sha256').update(clipData).digest('hex'); } catch (e) {}
        if (clipData == null) { reply(res, { ok: false, error: 'clip_set: cannot read source file' }); return; }
        if (clipData.length > MAX_CLIP_BYTES) { reply(res, { ok: false, error: 'clip_set: file too large' }); return; }
        var clipPsSha = null;
        try { clipPsSha = crypto.createHash('sha256').update(fs.readFileSync(CLIP_SCRIPT)).digest('hex'); } catch (e) {}
        if (clipPsSha !== CLIP_SCRIPT_SHA256) {
          log('CLIP_SET DENY script hash mismatch');
          reply(res, { ok: false, error: 'clip_set: helper script hash mismatch' });
          return;
        }
        var psExeClip = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
        var clipCmd = '"' + psExeClip + '" -NoProfile -ExecutionPolicy Bypass -File "' + CLIP_SCRIPT + '" -File "' + clipFile + '"';
        log('CLIP_SET ' + clipFile + ' sha256=' + clipSha + ' bytes=' + clipData.length);
        exec(clipCmd, { timeout: 60000, maxBuffer: 200 * 1024 * 1024, windowsHide: true }, function (err, stdout, stderr) {
          reply(res, { ok: !err, code: err ? (err.code || 1) : 0, out: stdout, err: stderr, sha256: clipSha, bytes: clipData.length });
          log('CLIP_SET DONE code=' + (err ? err.code : 0) + ' sha256=' + clipSha + ' bytes=' + clipData.length);
        });
        return;
      }

      // 受控 halt 清除通道：args ["unhalt"] —— 归档 halt 标记到 worker logs 后删除
      if (cmd.args && Array.isArray(cmd.args) && String(cmd.args[0] || '').toLowerCase() === 'unhalt') {
        if (cmd.args.length > 1) {
          reply(res, { ok: false, error: 'unhalt: no extra args' });
          return;
        }
        const HALT_FILE = 'C:\\Users\\Administrator\\Desktop\\operation\\.tj-worker.lock.halt.json';
        const HALT_ARCHIVE_DIR = 'C:\\TJ_STAGE29\\worker\\logs';
        let haltData = null;
        try { haltData = fs.readFileSync(HALT_FILE); } catch (e) {}
        if (haltData == null) {
          reply(res, { ok: true, archived: false, deleted: false, note: 'halt file not present' });
          return;
        }
        const ts = new Date().toISOString().replace(/[:.]/g, '-');
        const archivePath = path.join(HALT_ARCHIVE_DIR, 'halt-archive-' + ts + '.json');
        try {
          fs.mkdirSync(HALT_ARCHIVE_DIR, { recursive: true });
          fs.writeFileSync(archivePath, haltData);
          fs.unlinkSync(HALT_FILE);
          log('UNHALT archived=' + archivePath);
          reply(res, { ok: true, archived: true, archive_path: archivePath, deleted: true, halt_content: haltData.toString('utf8') });
        } catch (e) {
          reply(res, { ok: false, error: 'unhalt failed: ' + String(e) });
        }
        return;
      }

      // 受控只读通道：args ["irs_user"] —— 读 IRS 主窗口标题栏文本（worker 据此判断当前登录账户是否为 BOTP）。
      // 只读 PowerShell（Get-Process MainWindowTitle），无参数、无任意命令；桥不可达/进程不存在时 title 为空。
      if (cmd.args && Array.isArray(cmd.args) && String(cmd.args[0] || '').toLowerCase() === 'irs_user') {
        if (cmd.args.length > 1) {
          reply(res, { ok: false, error: 'irs_user: no extra args' });
          return;
        }
        var psExeUser = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
        var userCmd = '"' + psExeUser + '" -NoProfile -Command "Get-Process irsPOS -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty MainWindowTitle"';
        log('IRS_USER read');
        exec(userCmd, { timeout: 15000, maxBuffer: 1024 * 1024, windowsHide: true }, function (err, stdout, stderr) {
          var t = String(stdout || '').trim();
          reply(res, { ok: !err, title: t, err: stderr || '' });
          log('IRS_USER DONE title=' + t);
        });
        return;
      }

      if (cmd.args && Array.isArray(cmd.args)) {
        var sub = String(cmd.args[0] || '').toLowerCase();
        if (!allowArgsSubcommand(sub)) {
          log('ARGS DENY ' + sub);
          reply(res, { ok: false, error: 'args subcommand not allowed: ' + sub });
          return;
        }
        var c = '"' + AD + '" ' + cmd.args.map(function (a) { return '"' + String(a).replace(/"/g, '\\"') + '"'; }).join(' ');
        log('RUN ' + c);
        exec(c, { timeout: 120000, maxBuffer: 200 * 1024 * 1024, windowsHide: true }, function (err, stdout, stderr) {
          reply(res, { ok: !err, code: err ? (err.code || 1) : 0, out: stdout, err: stderr });
          log('DONE code=' + (err ? err.code : 0) + ' out_len=' + stdout.length);
        });
        return;
      }



      reply(res, { ok: false, error: 'unknown command' });
    });
  });
}

// 导出纯逻辑供离线测试；仅直接运行时才监听端口。
module.exports = {
  WRITE_ALLOW,
  READ_FILE_ALLOW,
  ARGS_ALLOW,
  CLIP_SRC_ALLOW,
  WORKER_CTL_SCRIPT,
  WORKER_CTL_SHA256,
  WORKER_CTL_ACTIONS,
  buildReadListAllow,
  defaultTempDir,
  realpathOrNull,
  normalizeRealPath,
  realIn,
  lexicalIn,
  realInUpTo,
  noJunctionUpTo,
  writeFileAtomic,
  allowArgsSubcommand,
  validatePoNo,
  validateAcctCode,
  sha256File,
  SQL_SCRIPTS,
  SQL_SERVER,
  SQL_DB,
  SQL_OUT,
  createServer,
};

if (require.main === module) {
  createServer().listen(PORT, '127.0.0.1', function () {
    console.log('irs bridge v3.2 (narrow candidate) on 127.0.0.1:' + PORT);
    log('STARTED v3.2-narrow-candidate');
  });
}
