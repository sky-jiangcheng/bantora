#!/usr/bin/env node
/**
 * 品牌一致性巡检：展示名、窗口标题、字标、README 与品牌手册必须同为
 * SentenceCraft / 磨句。技术标识（bundle id、配置目录、crate 名）不在此检查范围。
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// 巡检脚本在 frontend/ 下被 npm 调起，也被 CI 从仓库根直接跑；
// 路径一律相对仓库根解析，不看当前工作目录。
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];

function read(path) {
  const full = resolve(ROOT, path);
  if (!existsSync(full)) {
    failures.push(`缺少文件：${path}`);
    return '';
  }
  return readFileSync(full, 'utf8');
}

function expectIncludes(path, needle, label) {
  if (!read(path).includes(needle)) {
    failures.push(`${path}：${label}（找不到 ${JSON.stringify(needle)}）`);
  }
}

function expectExcludes(path, needle, label) {
  if (read(path).includes(needle)) {
    failures.push(`${path}：${label}（仍包含 ${JSON.stringify(needle)}）`);
  }
}

// 打包与窗口
expectIncludes('src-tauri/tauri.conf.json', '"productName": "SentenceCraft"', '产品名应为 SentenceCraft');
expectIncludes('src-tauri/tauri.conf.json', '"title": "SentenceCraft"', '窗口标题应为 SentenceCraft');
expectIncludes('src-tauri/tauri.conf.json', '"identifier": "app.opensay.desktop"', '技术标识不应随品牌改名');
expectIncludes('src-tauri/tauri.conf.json', '"mainBinaryName": "opensay"', '主二进制名不应随品牌改名');

// 运行时标题
expectIncludes('frontend/index.html', '<title>SentenceCraft 磨句</title>', 'HTML 标题应为 SentenceCraft 磨句');
expectIncludes('frontend/src/i18n/zh.ts', "'app.title': 'SentenceCraft 磨句'", '中文界面标题');
for (const locale of ['en', 'ja', 'de', 'es']) {
  expectIncludes(`frontend/src/i18n/${locale}.ts`, "'app.title': 'SentenceCraft'", `${locale} 界面标题`);
}

// 家族文案
expectIncludes('frontend/src/i18n/family.ts', '磨句家族', '中文家族名');
expectExcludes('frontend/src/i18n/family.ts', 'OpenSay', '家族文案仍含旧品牌');

// README 与字标
expectIncludes('README.md', '<h1 align="center">SentenceCraft</h1>', '英文 README 标题');
expectIncludes('README.md', 'brand/sentencraft-lockup.svg', '英文 README 字标');
expectExcludes('README.md', 'OpenSay', '英文 README 仍含旧品牌');
expectIncludes('README.zh-CN.md', '<h1 align="center">SentenceCraft 磨句</h1>', '中文 README 标题');
expectIncludes('README.zh-CN.md', 'brand/sentencraft-lockup.svg', '中文 README 字标');
expectExcludes('README.zh-CN.md', 'OpenSay', '中文 README 仍含旧品牌');

// 品牌手册与安装提示
expectIncludes('brand/BRAND.md', 'SentenceCraft 磨句 · 品牌手册 v4', '品牌手册版本');
expectIncludes('src-tauri/Info.macos.plist', 'SentenceCraft uses the microphone', 'macOS 麦克风说明');
expectExcludes('.github/workflows/release.yml', '/Applications/OpenSay.app', 'Release 安装提示仍含旧包名');
expectExcludes('scripts/release-macos.sh', '/Applications/OpenSay.app', '本地打包提示仍含旧包名');

// 字标文件本体
for (const lockup of ['brand/sentencraft-lockup.svg', 'brand/sentencraft-lockup-dark.svg']) {
  expectIncludes(lockup, '<title>SentenceCraft 磨句', '字标标题');
  if (!read(lockup).includes('<path')) {
    failures.push(`${lockup}：字标没有转曲路径`);
  }
}

if (failures.length) {
  console.error('品牌巡检失败：');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log('品牌巡检通过：SentenceCraft / 磨句 在窗口、界面、README、字标与安装提示中一致。');
