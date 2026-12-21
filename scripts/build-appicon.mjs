/**
 * Build the macOS/iOS layered app icon (Icon Composer `.icon`) from the mascot.
 *
 * Usage:
 *   node scripts/build-appicon.mjs            # render layers + compile Assets.car / AppIcon.icns
 *   node scripts/build-appicon.mjs --review   # also export the four looks into /tmp/appicon-review
 *
 * The artwork is the 3D clay mascot, cut out on a transparent background
 * (brand/opensay-mascot-transparent.png). macOS renders the rounded mask, the
 * Liquid Glass highlights, the shadow and the dark / tinted / clear looks itself,
 * so the document only carries flat layers: the mascot on top of the cream fill,
 * no rounded tile, no margin, no highlight stroke.
 *
 * The flat platform icons (Windows store, Linux, Android, iOS) are produced by
 * scripts/render-brand.mjs from brand/opensay-appicon-source.png.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICON_DIR = path.join(ROOT, 'src-tauri/icons/AppIcon.icon');
const ASSETS = path.join(ICON_DIR, 'Assets');
const OUT = path.join(ROOT, 'src-tauri/icons');
const SOURCE = path.join(ROOT, 'brand/opensay-mascot-transparent.png');
const TMP = '/tmp/appicon';
const REVIEW = '/tmp/appicon-review';
/**
 * Icon Composer 的 `ictool` 只用于 `--review` 导出预览。Xcode 把它放在不同
 * 位置（独立安装 / Xcode 内嵌），按候选路径探测，避免相对拼接出错。
 */
const ICTOOL = [
  '/Applications/Icon Composer.app/Contents/Executables/ictool',
  '/Applications/Xcode.app/Contents/Applications/Icon Composer.app/Contents/Executables/ictool',
  '/Applications/Xcode.app/Contents/Developer/usr/bin/ictool',
].find((p) => fs.existsSync(p)) ?? '';

/** 白色底板：Loomy 风格的「白底 + 米色圆 + 人物」套层，圆由 circle.png 图层提供。 */
const TILE_WHITE = 'srgb:1.00000,1.00000,1.00000,1.00000';
/** 深色模式底板：避免白色瓷砖在深色 Dock 上刺眼。 */
const TILE_DARK = 'srgb:0.15294,0.14510,0.13725,1.00000';
/** 图层渲染脚本：人物只做等比缩放 + 上移，像素不变；另生成米色圆。 */
const LAYERS_SCRIPT = path.join(ROOT, 'scripts/render-appicon-layers.py');

function main() {
  fs.mkdirSync(TMP, { recursive: true });
  fs.mkdirSync(ASSETS, { recursive: true });
  if (!fs.existsSync(SOURCE)) {
    throw new Error(`missing mascot source: ${SOURCE} (see brand/prompts/prompt_D_appsource.txt)`);
  }

  // 渲染两个图层：circle.png（米色圆，人物之后）+ mascot.png（人物，缩放上移）。
  execFileSync('python3', [LAYERS_SCRIPT], { stdio: 'inherit' });

  // Loomy 风格套层：白底 → 米色圆 → 人物。Icon Composer 中 layers 数组第一个
  // 图层在最前，所以 mascot 必须排在 circle 之前，否则圆会盖住人物。
  const icon = {
    fill: { 'automatic-gradient': TILE_WHITE },
    'fill-specializations': {
      dark: { 'automatic-gradient': TILE_DARK },
    },
    groups: [
      {
        layers: [
          { 'image-name': 'mascot.png', name: 'mascot' },
          { 'image-name': 'circle.png', name: 'circle' },
        ],
      },
    ],
    'supported-platforms': { squares: ['macOS'] },
  };
  fs.writeFileSync(path.join(ICON_DIR, 'icon.json'), `${JSON.stringify(icon, null, 2)}\n`);

  // Compile: Assets.car carries the four looks, AppIcon.icns covers Finder and older macOS.
  const compileDir = path.join(TMP, 'compiled');
  fs.rmSync(compileDir, { recursive: true, force: true });
  fs.mkdirSync(compileDir, { recursive: true });
  execFileSync(
    'xcrun',
    [
      'actool',
      ICON_DIR,
      '--compile',
      compileDir,
      '--platform',
      'macosx',
      '--minimum-deployment-target',
      '26.0',
      '--app-icon',
      'AppIcon',
      '--output-partial-info-plist',
      path.join(compileDir, 'partial.plist'),
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );

  for (const name of ['Assets.car', 'AppIcon.icns']) {
    const from = path.join(compileDir, name);
    if (!fs.existsSync(from)) throw new Error(`actool did not write ${name}`);
    fs.copyFileSync(from, path.join(OUT, name));
  }
  console.log('icon compiled:', path.join(OUT, 'Assets.car'), path.join(OUT, 'AppIcon.icns'));

  if (!process.argv.includes('--review')) return;

  if (!ICTOOL) {
    console.warn('未找到 ictool（Icon Composer），跳过 --review 预览导出；编译产物已生成。');
    return;
  }

  fs.rmSync(REVIEW, { recursive: true, force: true });
  fs.mkdirSync(REVIEW, { recursive: true });
  const renders = [
    ['default-256', 'Default', 256, 2],
    ['dark-256', 'Dark', 256, 2],
    ['tinted-256', 'TintedDark', 256, 2],
    ['clear-256', 'ClearLight', 256, 2],
    ['default-32', 'Default', 32, 2],
    ['default-16', 'Default', 16, 2],
  ];
  for (const [name, rendition, size, scale] of renders) {
    execFileSync(
      ICTOOL,
      [
        ICON_DIR,
        '--export-image',
        '--output-file',
        path.join(REVIEW, `${name}.png`),
        '--platform',
        'macOS',
        '--rendition',
        rendition,
        '--width',
        String(size),
        '--height',
        String(size),
        '--scale',
        String(scale),
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
  }
  console.log('review renders:', REVIEW);
}

main();
