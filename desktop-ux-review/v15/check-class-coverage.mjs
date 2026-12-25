/* 找出「DOM 里在用、但样式表里没有规则」的 class —— 重命名改到一半最容易漏的东西。 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { launch, newPage, goto, settle } from './lib.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const css = [
  'frontend/src/styles.css',
  'frontend/src/styles/components.css',
  'frontend/src/styles/tokens.css',
  'frontend/src/styles/mascots.css',
]
  .map((f) => readFileSync(path.join(ROOT, f), 'utf8'))
  .join('\n');

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 1440, height: 900 } });
await goto(page);

// 把四个一级视图都走一遍，收集所有出现过的 class
const views = ['tab-practice', 'tab-review', 'tab-growth', 'tab-settings'];
const seen = new Set();
const collect = async () => {
  const cls = await page.evaluate(() => {
    const out = new Set();
    for (const el of document.querySelectorAll('*')) {
      const c = el.className;
      if (typeof c !== 'string' || !c) continue;
      for (const one of c.split(/\s+/)) if (one) out.add(one);
    }
    return Array.from(out);
  });
  for (const c of cls) seen.add(c);
};
await collect();
for (const v of views) {
  await page.click(`#${v}`).catch(() => {});
  await settle(page, 600);
  await collect();
}

const missing = [];
for (const c of seen) {
  // CSS 里出现过的类名（含作为选择器的一部分）
  if (!new RegExp(`\\.${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`).test(css)) {
    missing.push(c);
  }
}
console.log(`DOM 里出现 ${seen.size} 个 class`);
console.log(`样式表里找不到规则的 ${missing.length} 个：`);
for (const m of missing.sort()) console.log('  -', m);
await browser.close();
