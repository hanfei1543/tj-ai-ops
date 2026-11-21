// Bridge 安全收窄 —— 离线安全测试（纯逻辑，不碰真实 Windows 路径 / 生产 Queue / 生产 bridge）。
// 用 Linux tmp 目录 + symlink 模拟 Windows 目录与 Junction，验证 realpath 防护与 args 白名单。
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const bridge = require('../scripts/tunnel/bridge.narrow-v1.js');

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
  fs.symlinkSync(outside, junc, 'junction'); // symlink 等价 Windows junction：realpath 都解析到真实路径
  assert.strictEqual(bridge.realIn(path.join(junc, 'secret.txt'), [allow]), false);
});

test('realIn: symlink 指向白名单本身仍放行（不误拒合法链接）', () => {
  const { allow } = mkTmp();
  const link = path.join(allow, 'selflink');
  fs.symlinkSync(allow, link, 'junction');
  assert.strictEqual(bridge.realIn(path.join(link, 'inside.txt'), [allow]), true);
});

test('realParentIn: 白名单父目录放行（写新文件）', () => {
  const { allow } = mkTmp();
  assert.strictEqual(bridge.realParentIn(path.join(allow, 'newfile.xlsx'), [allow]), true);
});

test('realParentIn: 父目录不存在 fail-closed', () => {
  const { allow } = mkTmp();
  assert.strictEqual(bridge.realParentIn(path.join(allow, 'nosub', 'f.xlsx'), [allow]), false);
});

test('realParentIn: 父目录 symlink 穿越被拒', () => {
  const { allow, outside } = mkTmp();
  const junc = path.join(allow, 'junc');
  fs.symlinkSync(outside, junc, 'junction');
  assert.strictEqual(bridge.realParentIn(path.join(junc, 'f.xlsx'), [allow]), false);
});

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

test('WRITE_ALLOW 保留 GR_Queue（兼容 verify-deploy.ps1 的字符串检查）', () => {
  assert.ok(bridge.WRITE_ALLOW.some((d) => d.includes('GR_Queue')));
  assert.ok(bridge.WRITE_ALLOW.some((d) => d.includes('PO_Queue')));
  // 仍只放开 Pending，不含 Processing/Done/Failed（不扩大写范围）
  for (const d of bridge.WRITE_ALLOW) {
    assert.ok(d.endsWith('\\Pending'), d);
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
