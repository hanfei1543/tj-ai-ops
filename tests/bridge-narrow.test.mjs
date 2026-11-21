// Bridge 安全收窄 —— 离线安全测试（纯逻辑，不碰真实 Windows 路径 / 生产 Queue / 生产 bridge）。
// 用 Linux tmp 目录 + symlink 模拟 Windows 目录与 Junction，验证 realpath 防护、独占原子写与 args 白名单。
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const bridge = require('../scripts/tunnel/bridge.narrow-v1.js');
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GR_WORKER_DIR = path.join(__dirname, '..', 'scripts', 'windows', 'gr-worker');

function mkTmp() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-narrow-'));
  const allow = path.join(root, 'allow');
  const outside = path.join(root, 'outside');
  fs.mkdirSync(allow);
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(allow, 'inside.txt'), 'in');
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');
  return { root, allow, outside };
}

// ---- realIn ----
test('realIn: 白名单内文件放行', () => {
  const { allow } = mkTmp();
  assert.strictEqual(bridge.realIn(path.join(allow, 'inside.txt'), [allow]), true);
});
test('realIn: 白名单外文件拒绝', () => {
  const { allow, outside } = mkTmp();
  assert.strictEqual(bridge.realIn(path.join(outside, 'secret.txt'), [allow]), false);
});
test('realIn: 不存在路径 fail-closed', () => {
  const { allow } = mkTmp();
  assert.strictEqual(bridge.realIn(path.join(allow, 'nope.txt'), [allow]), false);
});
test('realIn: 子目录前缀匹配放行', () => {
  const { allow } = mkTmp();
  const sub = path.join(allow, 'sub');
  fs.mkdirSync(sub);
  fs.writeFileSync(path.join(sub, 'x.txt'), 'x');
  assert.strictEqual(bridge.realIn(path.join(sub, 'x.txt'), [allow]), true);
});
test('realIn: symlink 穿越白名单被拒（Junction 防护）', () => {
  const { allow, outside } = mkTmp();
  const junc = path.join(allow, 'junc');
  fs.symlinkSync(outside, junc, 'junction');
  assert.strictEqual(bridge.realIn(path.join(junc, 'secret.txt'), [allow]), false);
});
test('realIn: symlink 指向白名单本身仍放行（不误拒合法链接）', () => {
  const { allow } = mkTmp();
  const link = path.join(allow, 'selflink');
  fs.symlinkSync(allow, link, 'junction');
  assert.strictEqual(bridge.realIn(path.join(link, 'inside.txt'), [allow]), true);
});

// ---- lexicalIn（无副作用词法检查）----
test('lexicalIn: 白名单内路径放行（含 .. 归一化）', () => {
  const { allow } = mkTmp();
  assert.strictEqual(bridge.lexicalIn(path.join(allow, 'sub', '..', 'f.txt'), [allow]), true);
});
test('lexicalIn: .. 逃逸到白名单外拒绝', () => {
  const { allow } = mkTmp();
  assert.strictEqual(bridge.lexicalIn(path.join(allow, '..', 'outside', 'f.txt'), [allow]), false);
});
test('lexicalIn: 白名单外绝对路径拒绝', () => {
  const { allow, outside } = mkTmp();
  assert.strictEqual(bridge.lexicalIn(path.join(outside, 'f.txt'), [allow]), false);
});
test('lexicalIn: 无副作用（不创建目录）', () => {
  const { allow } = mkTmp();
  const deep = path.join(allow, 'nosub', 'deeper', 'f.txt');
  bridge.lexicalIn(deep, [allow]);
  assert.strictEqual(fs.existsSync(path.join(allow, 'nosub')), false, 'lexicalIn 不应创建目录');
});

// ---- realInUpTo（已存在祖先 realpath 校验，无副作用）----
test('realInUpTo: 已存在祖先在白名单内放行', () => {
  const { allow } = mkTmp();
  assert.strictEqual(bridge.realInUpTo(path.join(allow, 'nosub', 'f.xlsx'), [allow]), true);
});
test('realInUpTo: 祖先 symlink 穿越拒绝', () => {
  const { allow, outside } = mkTmp();
  const junc = path.join(allow, 'junc');
  fs.symlinkSync(outside, junc, 'junction');
  assert.strictEqual(bridge.realInUpTo(path.join(junc, 'f.xlsx'), [allow]), false);
});
test('realInUpTo: 无副作用（不创建目录）', () => {
  const { allow } = mkTmp();
  bridge.realInUpTo(path.join(allow, 'nosub', 'f.xlsx'), [allow]);
  assert.strictEqual(fs.existsSync(path.join(allow, 'nosub')), false, 'realInUpTo 不应创建目录');
});

// ---- writeFileAtomic（独占 + 复核 + 清理）----
test('writeFileAtomic: 正常写且内容正确', () => {
  const { allow } = mkTmp();
  const target = path.join(allow, 'out.bin');
  bridge.writeFileAtomic(target, Buffer.from('hello'));
  assert.strictEqual(fs.readFileSync(target, 'utf8'), 'hello');
  assert.strictEqual(fs.existsSync(target + '.part'), false, '.part 应被 rename 移走');
});
test('writeFileAtomic: 目标 .part 已存在则拒绝（防覆盖/符号链接）', () => {
  const { allow } = mkTmp();
  const target = path.join(allow, 'out2.bin');
  fs.writeFileSync(target + '.part', 'preexisting');
  assert.throws(() => bridge.writeFileAtomic(target, Buffer.from('new')), /EEXIST|exist/i);
  assert.strictEqual(fs.readFileSync(target + '.part', 'utf8'), 'preexisting');
  assert.strictEqual(fs.existsSync(target), false);
});
test('writeFileAtomic: .part 是 symlink 则拒绝且不写目标', () => {
  const { allow, outside } = mkTmp();
  const target = path.join(allow, 'out3.bin');
  fs.symlinkSync(path.join(outside, 'victim.txt'), target + '.part', 'file');
  assert.throws(() => bridge.writeFileAtomic(target, Buffer.from('x')));
  assert.strictEqual(fs.existsSync(target), false, '目标不应被创建');
});

// ---- allowArgsSubcommand ----
test('allowArgsSubcommand: launch 拒绝（档一禁执行入口）', () => {
  assert.strictEqual(bridge.allowArgsSubcommand('launch'), false);
  assert.strictEqual(bridge.allowArgsSubcommand('LAUNCH'), false);
});
test('allowArgsSubcommand: 危险命令全部拒绝', () => {
  for (const s of ['open-system-surface', 'clipboard-get', 'clipboard-set', 'clipboard-clear',
    'batch', 'mcp', 'trace', 'session', 'cursor-overlay']) {
    assert.strictEqual(bridge.allowArgsSubcommand(s), false, s);
  }
});
test('allowArgsSubcommand: 只读/UI/窗口管理命令放行', () => {
  for (const s of ['version', 'snapshot', 'find', 'list-windows', 'list-apps', 'screenshot',
    'get', 'is', 'click', 'type', 'set-value', 'press', 'focus', 'select', 'toggle',
    'restore', 'close-app', 'wait', 'focus-window', 'help']) {
    assert.strictEqual(bridge.allowArgsSubcommand(s), true, s);
  }
});
test('allowArgsSubcommand: 未知命令 fail-closed', () => {
  assert.strictEqual(bridge.allowArgsSubcommand('exec'), false);
  assert.strictEqual(bridge.allowArgsSubcommand('run'), false);
  assert.strictEqual(bridge.allowArgsSubcommand(''), false);
});

// ---- 白名单常量 ----
test('WRITE_ALLOW: 保留 PO/GR Pending + 新增 Downloads Outbox', () => {
  const list = bridge.WRITE_ALLOW;
  assert.ok(list.some((d) => d.includes('PO_Queue') && d.endsWith('\\Pending')), 'PO Pending');
  assert.ok(list.some((d) => d.includes('GR_Queue') && d.endsWith('\\Pending')), 'GR Pending');
  assert.ok(list.some((d) => d === 'C:\\Users\\Administrator\\Downloads\\TJ-Hermes-Exchange\\Outbox'), 'Downloads Outbox');
  assert.ok(!list.includes('C:\\Users\\Administrator\\Downloads'), '不应放行整个 Downloads');
  for (const d of list) {
    if (d.includes('PO_Queue') || d.includes('GR_Queue')) assert.ok(d.endsWith('\\Pending'), d);
  }
});
test('buildReadListAllow 含全部 A.1/A.2 目录级路径', () => {
  const temp = 'C:\\Users\\Administrator\\AppData\\Local\\Temp';
  const list = bridge.buildReadListAllow(temp);
  assert.ok(list.some((d) => d === 'C:\\Users\\Administrator\\Downloads'), 'Downloads');
  assert.ok(list.some((d) => d === 'C:\\TJ_STAGE29'), 'TJ_STAGE29');
  assert.ok(list.some((d) => d.includes('GR_Queue')), 'GR_Queue');
  assert.ok(list.some((d) => d.includes('PO_Queue')), 'PO_Queue');
  assert.ok(list.some((d) => d === path.join(temp, 'TJ_STAGE29FG_ReadOnly')), 'TEMP read-only');
});
test('READ_FILE_ALLOW 仅含 C:\\irs 三个文件（不放整个 C:\\irs）', () => {
  assert.deepStrictEqual(bridge.READ_FILE_ALLOW, [
    'C:\\irs\\bridge.log',
    'C:\\irs\\bridge.js',
    'C:\\irs\\start.bat',
  ]);
});

// ---- noJunctionUpTo（防 junction，但不要求祖先在 allowList）----
test('noJunctionUpTo: 已存在目录非 junction 放行', () => {
  const { allow } = mkTmp();
  assert.strictEqual(bridge.noJunctionUpTo(path.join(allow, 'sub', 'f.txt')), true);
});
test('noJunctionUpTo: junction 目录拒绝', () => {
  const { allow, outside } = mkTmp();
  const junc = path.join(allow, 'junc');
  fs.symlinkSync(outside, junc, 'junction');
  assert.strictEqual(bridge.noJunctionUpTo(path.join(junc, 'f.txt')), false);
});
test('noJunctionUpTo: 未创建目录往上找已存在非 junction 放行（Outbox 首写场景）', () => {
  const { allow } = mkTmp();
  assert.strictEqual(bridge.noJunctionUpTo(path.join(allow, 'notyet', 'deeper', 'f.txt')), true);
});

// ---- 端到端 write 流程模拟（lexicalIn + noJunctionUpTo + mkdir + writeFileAtomic）----
function simulateWrite(wp, allowList) {
  if (!bridge.lexicalIn(wp, allowList)) return { ok: false, error: 'path not in whitelist' };
  if (!bridge.noJunctionUpTo(path.dirname(wp))) return { ok: false, error: 'path not in whitelist' };
  fs.mkdirSync(path.dirname(wp), { recursive: true });
  bridge.writeFileAtomic(wp, Buffer.from('data'));
  return { ok: true };
}
test('端到端: 新目录（未创建）写成功（Outbox 首写场景）', () => {
  const { allow } = mkTmp();
  const sub2 = path.join(allow, 'newoutbox', 'sub');
  const r = simulateWrite(path.join(sub2, 'f.txt'), [allow]);
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(fs.readFileSync(path.join(sub2, 'f.txt'), 'utf8'), 'data');
});
test('端到端: junction 穿越写拒绝', () => {
  const { allow, outside } = mkTmp();
  const junc = path.join(allow, 'junc');
  fs.symlinkSync(outside, junc, 'junction');
  const r = simulateWrite(path.join(junc, 'evil.txt'), [allow]);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(fs.existsSync(path.join(outside, 'evil.txt')), false, '不应写到外部');
});
test('端到端: .. 逃逸写拒绝', () => {
  const { allow } = mkTmp();
  const r = simulateWrite(path.join(allow, '..', 'outside', 'evil.txt'), [allow]);
  assert.strictEqual(r.ok, false);
});

// ---- 受控 SQL 只读通道（档二）校验逻辑 ----
test('validatePoNo: 合法 PO 放行', () => {
  assert.strictEqual(bridge.validatePoNo('PO26000784'), true);
  assert.strictEqual(bridge.validatePoNo('PO00000001'), true);
});
test('validatePoNo: 非法 PO 拒绝（少位/错前缀/注入）', () => {
  assert.strictEqual(bridge.validatePoNo('PO2600784'), false);
  assert.strictEqual(bridge.validatePoNo('P026000784'), false);
  assert.strictEqual(bridge.validatePoNo('PO26000784; DROP'), false);
  assert.strictEqual(bridge.validatePoNo(''), false);
  assert.strictEqual(bridge.validatePoNo(null), false);
});
test('validateAcctCode: 合法供应商编码放行', () => {
  assert.strictEqual(bridge.validateAcctCode('4000/C17'), true);
  assert.strictEqual(bridge.validateAcctCode('CHIN-LAI_1'), true);
});
test('validateAcctCode: 非法供应商编码拒绝（分号/引号/空格注入）', () => {
  assert.strictEqual(bridge.validateAcctCode('4000/C17; xp_cmdshell'), false);
  assert.strictEqual(bridge.validateAcctCode('4000 "C17"'), false);
  assert.strictEqual(bridge.validateAcctCode(''), false);
});
test('SQL_SCRIPTS: 两种模式齐 + 脚本名 + SHA256 均为 64 位 hex', () => {
  assert.deepStrictEqual(Object.keys(bridge.SQL_SCRIPTS).sort(), ['post_readback', 'pre_save']);
  assert.strictEqual(bridge.SQL_SCRIPTS.pre_save.file, 'sql-pre-save-check.ps1');
  assert.strictEqual(bridge.SQL_SCRIPTS.post_readback.file, 'post-save-readback.ps1');
  assert.match(bridge.SQL_SCRIPTS.pre_save.sha256, /^[0-9a-f]{64}$/);
  assert.match(bridge.SQL_SCRIPTS.post_readback.sha256, /^[0-9a-f]{64}$/);
});
test('SQL 固定连接常量：Server/DB/Out 只读', () => {
  assert.strictEqual(bridge.SQL_SERVER, '.\\IRS');
  assert.strictEqual(bridge.SQL_DB, 'iReliance');
  assert.strictEqual(bridge.SQL_OUT, 'C:\\TJ_STAGE29\\sql-result.json');
});
test('SQL 脚本 SHA256 与磁盘文件一致（机械保证，防手抄错误）', () => {
  const preSave = path.join(GR_WORKER_DIR, 'sql-pre-save-check.ps1');
  const postReadback = path.join(GR_WORKER_DIR, 'post-save-readback.ps1');
  assert.strictEqual(bridge.SQL_SCRIPTS.pre_save.sha256, bridge.sha256File(preSave), 'pre_save 哈希不一致');
  assert.strictEqual(bridge.SQL_SCRIPTS.post_readback.sha256, bridge.sha256File(postReadback), 'post_readback 哈希不一致');
});
test('sha256File: 存在文件返回 64 位 hex；不存在返回 null', () => {
  const { allow } = mkTmp();
  const f = path.join(allow, 'h.txt');
  fs.writeFileSync(f, 'abc');
  assert.match(bridge.sha256File(f), /^[0-9a-f]{64}$/);
  assert.strictEqual(bridge.sha256File(path.join(allow, 'nope.txt')), null);
});
