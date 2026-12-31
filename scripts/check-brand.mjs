#!/usr/bin/env node
/**
 * 品牌一致性巡检：展示名、窗口标题、字标、README 与品牌手册必须同为
 * SoloLexis（v7 茶话泡）。v3/v4 的 SentenceCraft / 磨句 不得回流。
 * 技术标识（bundle id、配置目录、crate 名）不在此检查范围，且不应随品牌改名。
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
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
expectIncludes('src-tauri/tauri.conf.json', '"productName": "SoloLexis"', '产品名应为 SoloLexis');
expectIncludes('src-tauri/tauri.conf.json', '"title": "SoloLexis"', '窗口标题应为 SoloLexis');
expectIncludes('src-tauri/tauri.conf.json', '"identifier": "app.sololexis.desktop"', 'bundle id 必须是 app.sololexis.desktop');
expectIncludes('src-tauri/tauri.conf.json', '"mainBinaryName": "sololexis"', '主二进制名必须是 sololexis');
expectExcludes('src-tauri/tauri.conf.json', 'zantela', '打包配置仍含上一代技术标识');
expectExcludes('frontend/package.json', 'zantela', '前端包名仍含上一代名');
expectIncludes('core/src/keychain.rs', '"sololexis-master-key"', '钥匙串条目名应为 sololexis-master-key');
expectIncludes('core/src/config.rs', 'pub const APP_SLUG: &str = "sololexis";', '配置目录 slug 应为 sololexis');
expectExcludes('src-tauri/tauri.conf.json', 'SentenceCraft', '打包配置仍含 v4 品牌名');

// iOS 是唯一被外部账户钉住的机器身份：App ID 与描述文件（"OpenSay App Store"）在
// Apple 侧不可改名，改成 app.sololexis.desktop.ios 会直接 archive 失败。这里正向锁死
// 现状，避免下次 sweep 又把它顺手改掉；真要换成 sololexis，必须先新建 App ID + 描述文件。
expectIncludes(
  'src-tauri/tauri.ios.conf.json',
  '"identifier": "app.opensay.desktop.ios"',
  'iOS bundle id 必须与 Apple 侧 App ID / 描述文件一致（app.opensay.desktop.ios）',
);
expectIncludes(
  '.github/workflows/release.yml',
  '<key>app.opensay.desktop.ios</key>',
  'iOS 导出 plist 的 provisioningProfiles key 必须与 iOS bundle id 一致',
);

// 运行时标题
expectIncludes('frontend/index.html', '<title>SoloLexis</title>', 'HTML 标题应为 SoloLexis');
expectIncludes('frontend/src/i18n/zh.ts', "'app.title': 'SoloLexis'", '中文界面标题');
for (const locale of ['en', 'ja', 'de', 'es']) {
  expectIncludes(`frontend/src/i18n/${locale}.ts`, "'app.title': 'SoloLexis'", `${locale} 界面标题`);
}
expectExcludes('frontend/src/ui/settings.ts', '磨句家族', '设置页家族名兜底仍含 v4 品牌名');

// 品牌口径
expectIncludes('README.zh-CN.md', '碎片时间，安静练表达', '中文标语');
expectIncludes('README.md', 'Practice quietly, say it steadily.', '英文标语');
expectIncludes('brand/BRAND.md', '# SoloLexis · 品牌手册', '品牌手册主名');
expectExcludes('brand/BRAND.md', 'Zantela 茶话泡', '品牌手册仍用旧名描述标识');
expectIncludes('README.md', 'github.com/sky-jiangcheng/sololexis', '英文 README 仓库链接');
expectIncludes('README.zh-CN.md', 'github.com/sky-jiangcheng/sololexis', '中文 README 仓库链接');

// 场景体系：茶水间五景必须落地在场景表
for (const id of ['pantry-chat', 'elevator-30s', 'icebreaker', 'friday-plan', 'pantry-hot']) {
  expectIncludes('frontend/src/lib/scenarios.ts', `id: '${id}'`, `茶水间场景 ${id}`);
}

// 家族文案
expectIncludes('frontend/src/i18n/family.ts', '茶水间同事', '中文家族名');
expectExcludes('frontend/src/i18n/family.ts', '磨句家族', '家族文案仍含 v4 品牌');

// README 与字标
expectIncludes('README.md', '<h1 align="center">SoloLexis', '英文 README 标题');
expectIncludes('README.md', 'brand/sololexis-lockup.svg', '英文 README 字标');
expectExcludes('README.md', 'SentenceCraft', '英文 README 仍含 v4 品牌');
expectExcludes('README.md', 'OpenSay', '英文 README 仍含旧品牌');
expectIncludes('README.zh-CN.md', '<h1 align="center">SoloLexis</h1>', '中文 README 标题');
expectIncludes('README.zh-CN.md', 'brand/sololexis-lockup.svg', '中文 README 字标');
expectExcludes('README.zh-CN.md', 'SentenceCraft', '中文 README 仍含 v4 品牌');
expectExcludes('README.zh-CN.md', 'OpenSay', '中文 README 仍含旧品牌');

// 品牌手册与安装提示
expectIncludes('brand/BRAND.md', '品牌手册 v7', '品牌手册版本');
expectIncludes('src-tauri/Info.macos.plist', 'SoloLexis uses the microphone', 'macOS 麦克风说明');
expectExcludes('.github/workflows/release.yml', '/Applications/OpenSay.app', 'Release 安装提示仍含旧包名');
expectExcludes('.github/workflows/release.yml', '/Applications/SentenceCraft.app', 'Release 安装提示仍含 v4 包名');
expectExcludes('scripts/release-macos.sh', '/Applications/OpenSay.app', '本地打包提示仍含旧包名');
expectExcludes('scripts/release-macos.sh', '/Applications/SentenceCraft.app', '本地打包提示仍含 v4 包名');

// 字标文件本体
const LOCKUP = 'brand/sololexis-lockup.svg';
const LOCKUP_DARK = 'brand/sololexis-lockup-dark.svg';
for (const lockup of [LOCKUP, LOCKUP_DARK]) {
  expectIncludes(lockup, '<title>SoloLexis', '字标标题');
  if (!read(lockup).includes('<path')) {
    failures.push(`${lockup}：字标没有转曲路径`);
  }
}

// 资产命名：品牌资产一律 sololexis-*，旧名不得回流；所有 SVG 标题不得出现 SoloLexis
const brandDir = resolve(ROOT, 'brand');
for (const entry of readdirSync(brandDir)) {
  if (entry.startsWith('zantela-')) {
    failures.push(`brand/${entry}：资产仍用上一代前缀 zantela-`);
  }
}
for (const entry of readdirSync(brandDir).filter((n) => n.endsWith('.svg'))) {
  if (read(`brand/${entry}`).includes('Zantela')) {
    failures.push(`brand/${entry}：<title> / 注释里仍有旧名 Zantela`);
  }
}

// 茶话泡（v7 品牌符号）：形状与资产都必须对得上
const MARK = 'brand/sololexis-mark.svg';
expectIncludes(MARK, '茶话泡', '茶话泡符号标题');
// 符号本体：身体 + 尾巴两条路径，条杠是圆角矩形
if ((read(MARK).match(/<path /g) ?? []).length !== 2) {
  failures.push(`${MARK}：茶话泡必须是「身体 + 尾巴」两条路径`);
}
if ((read(MARK).match(/<rect /g) ?? []).length !== 3) failures.push(`${MARK}：完整版必须是 3 条杠`);
if (/Gradient|gradient/.test(read(MARK))) failures.push(`${MARK}：符号里出现了渐变（红线 05）`);
if (/stroke="/.test(read(MARK))) failures.push(`${MARK}：符号里出现了描边（红线 02）`);

for (const mark of ['brand/sololexis-mark-compact.svg', 'brand/sololexis-mark-mini.svg']) {
  const rects = (read(mark).match(/<rect /g) ?? []).length;
  if (mark.includes('compact') && rects !== 2) failures.push(`${mark}：紧凑版必须是 2 条杠`);
  if (mark.includes('mini') && rects !== 1) failures.push(`${mark}：超小版必须是 1 条杠`);
}

// 单色版必须真镂空（mask），不能只是涂成另一种颜色
for (const mono of ['brand/sololexis-mark-mono-black.svg', 'brand/sololexis-mark-mono-white.svg', 'brand/sololexis-mark-mono-gray.svg']) {
  if (!read(mono).includes('<mask')) failures.push(`${mono}：单色版必须用 mask 真镂空`);
}

// 应用图标：底板允许渐变与投影，但必须有气泡与三色条杠
const APPICON = 'brand/sololexis-appicon.svg';
const appicon = read(APPICON);
if (!/linearGradient/.test(appicon)) failures.push(`${APPICON}：应用图标底板应有品牌渐变`);
if ((appicon.match(/<rect x="34/g) ?? []).length < 3) failures.push(`${APPICON}：应用图标应有 3 条条杠`);

// 界面内联版本与 SVG 资产的几何必须一致（同一套模数，不能各画各的）
const inline = read('frontend/src/ui/brand-mark.ts');
if (!inline.includes('export function brandMark')) {
  failures.push('frontend/src/ui/brand-mark.ts：缺少 brandMark()（茶话泡符号）');
}
const bodyMatch = read(MARK).match(/<path d="(M 44[^"]+)"/);
if (!bodyMatch) {
  failures.push(`${MARK}：找不到气泡身体路径`);
} else {
  // 资产里是带小数位的路径，内联版去掉了小数；按去零后的字符串比对
  const normalized = bodyMatch[1].replace(/(\d+)\.\d+/g, '$1');
  if (!inline.includes(normalized)) {
    failures.push('frontend/src/ui/brand-mark.ts：气泡路径与 brand/sololexis-mark.svg 不一致（几何只有一处权威）');
  }
}

// 字标（转曲字样）：界面内联版必须与资产逐字一致，两档资产之间也必须同一条路径
function assetWordPath(svg) {
  // 锁标里唯一带 transform 的那条 path 就是字样（符号组在 <g> 里，路径没有 transform）
  const match = svg.match(/<path\s+transform="[^"]*"\s+d="([^"]+)"/);
  return match ? match[1] : '';
}

function inlineWordPath() {
  const source = read('frontend/src/ui/brand-wordmark.ts');
  const start = source.indexOf('const WORDMARK_PATH');
  const end = source.indexOf(';', start);
  if (start < 0 || end < 0) return '';
  return [...source.slice(start, end).matchAll(/'([^']*)'/g)].map((m) => m[1]).join('');
}

const lockupWord = assetWordPath(read(LOCKUP));
const lockupDarkWord = assetWordPath(read(LOCKUP_DARK));
if (!lockupWord) {
  failures.push(`${LOCKUP}：找不到字样路径`);
} else if (inlineWordPath() !== lockupWord) {
  failures.push(
    'frontend/src/ui/brand-wordmark.ts：字样路径与 brand/sololexis-lockup.svg 不一致（转曲几何只有一处权威）',
  );
}
if (lockupWord && lockupDarkWord !== lockupWord) {
  failures.push(`${LOCKUP_DARK}：深色版字样路径与浅色版不是同一条（只能换填色，不能换字形）`);
}

// 横排锁标：组合规则（BRAND.md §6 / §7.1）要在界面里真的成立
const lockup = read('frontend/src/ui/brand-lockup.ts');
expectIncludes('frontend/src/ui/brand-lockup.ts', 'LOCKUP_GAP_RATIO = 2.6', '锁标间距比例（2.6 × 首条线宽）');

// 每档的尺寸写在 SPEC 表里：完整版（三条杠）≥48px，紧凑版（两条杠）20–48px。
const fullSpec = lockup.match(/full:\s*\{\s*mark:\s*(\d+),\s*word:\s*(\d+)\s*\}/);
const compactSpec = lockup.match(/compact:\s*\{\s*mark:\s*(\d+),\s*word:\s*(\d+)\s*\}/);
if (!fullSpec || !compactSpec) {
  failures.push('frontend/src/ui/brand-lockup.ts：找不到锁标档位规格表（full / compact 的 mark 与 word）');
} else {
  const fullMark = Number(fullSpec[1]);
  const compactMark = Number(compactSpec[1]);
  if (fullMark < 48) {
    failures.push(`frontend/src/ui/brand-lockup.ts：完整版符号 ${fullMark}px < 48px（BRAND.md §7.1）`);
  }
  if (compactMark < 20 || compactMark > 48) {
    failures.push(
      `frontend/src/ui/brand-lockup.ts：紧凑版符号 ${compactMark}px 不在 20–48px 区间（BRAND.md §7.1）`,
    );
  }
}
// 侧栏品牌位固定用紧凑版：48px 的完整版摆在侧栏里过于抢眼。
expectIncludes('frontend/src/ui/shell.ts', "brandLockup('compact')", '侧栏品牌位用紧凑版符号（两条杠）');

// 锁标资产里的相对位置：符号组的缩放、字样基线的高度。
// 界面内联版照搬这组数（brand-lockup.ts 的 BASELINE_GAP = 0.95 / 0.73），
// 资产改了这里也要跟着改——不然界面里的字样会跟资产对不上。
const assetScale = Number(read(LOCKUP).match(/scale\(([\d.]+)\)/)?.[1]);
const assetWordY = Number(read(LOCKUP).match(/<path transform="translate\([\d.]+,([\d.]+)\)"/)?.[1]);
if (assetScale !== 0.73 || assetWordY !== 75.71) {
  failures.push(
    `${LOCKUP}：符号组缩放或字样基线变了（scale=${assetScale} / 基线 y=${assetWordY}），` +
      '界面内联版 brand-lockup.ts 的 BASELINE_GAP 要跟着改',
  );
}
expectIncludes('frontend/src/ui/brand-lockup.ts', 'BASELINE_GAP = 0.95 / 0.73', '字样基线与气泡本体底沿的关系');

// 侧栏品牌块：符号 + 字标 + 副标题三层都要在
expectIncludes('frontend/src/styles.css', '.side-brand-sub', '侧栏品牌块副标题样式');
expectIncludes('frontend/src/styles.css', '.brand-lockup', '横排锁标样式');
for (const locale of ['zh', 'en', 'ja', 'de', 'es']) {
  expectIncludes(`frontend/src/i18n/${locale}.ts`, "'brand.subtitle':", `${locale} 品牌块副标题`);
}

// 轻条纹零件系统仍在（打字节奏 / 进度 / 里程碑）
expectIncludes('brand/sololexis-bars-full.svg', 'stroke-linecap="round"', '条纹圆头端点');
for (const mark of ['brand/sololexis-bars-full.svg', 'brand/sololexis-bars-full-dark.svg']) {
  const svg = read(mark);
  if ((svg.match(/<line /g) ?? []).length !== 3) failures.push(`${mark}：完整版必须是 3 条杠`);
  // 红线 05：三色各自纯色，标识里不许出现渐变
  if (/Gradient|gradient/.test(svg)) failures.push(`${mark}：标识里出现了渐变（红线 05）`);
}
for (const mark of ['brand/sololexis-bars-compact.svg', 'brand/sololexis-bars-mini.svg']) {
  if ((read(mark).match(/<line /g) ?? []).length !== 2) failures.push(`${mark}：小尺寸档必须是 2 条杠`);
}

// 三色职务令牌必须在 tokens.css 里，且顺序不换
expectIncludes('frontend/src/styles/tokens.css', '--brand-talk: #0f62fe', '聊条主色');
expectIncludes('frontend/src/styles/tokens.css', '--brand-learn: #4c8dff', '学条天蓝');
expectIncludes('frontend/src/styles/tokens.css', '--brand-grow: #f28c5a', '进条暖橙');
// 茶话泡的界面内取色令牌
expectIncludes('frontend/src/styles/tokens.css', '--brand-mark:', '茶话泡气泡色令牌');
expectIncludes('frontend/src/styles/tokens.css', '--brand-mark-bar:', '茶话泡条杠负形色令牌');

// 标识与图标资产
for (const asset of [
  'brand/sololexis-mark.svg',
  'brand/sololexis-mark-dark.svg',
  'brand/sololexis-mark-compact.svg',
  'brand/sololexis-mark-compact-dark.svg',
  'brand/sololexis-mark-mini.svg',
  'brand/sololexis-mark-mini-dark.svg',
  'brand/sololexis-mark-mono-black.svg',
  'brand/sololexis-mark-mono-white.svg',
  'brand/sololexis-mark-mono-gray.svg',
  'brand/sololexis-bars-full.svg',
  'brand/sololexis-bars-full-dark.svg',
  'brand/sololexis-bars-full-solid.svg',
  'brand/sololexis-bars-compact.svg',
  'brand/sololexis-bars-mini.svg',
  'brand/sololexis-bars-mono-black.svg',
  'brand/sololexis-bars-mono-white.svg',
  'brand/sololexis-bars-mono-gray.svg',
  'brand/sololexis-lockup-stacked.svg',
  'brand/sololexis-appicon.svg',
  'brand/sololexis-appicon-source.png',
  'frontend/public/favicon.svg',
]) {
  if (!existsSync(resolve(ROOT, asset))) failures.push(`缺少品牌资产：${asset}`);
}

if (failures.length) {
  console.error('品牌巡检失败：');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log('品牌巡检通过：SoloLexis 茶话泡 在窗口、界面、场景表、字标、图标与安装提示中一致。');
