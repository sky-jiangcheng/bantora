/* 复现五：一直有交互活动时，Chrome 能不能活过 60 秒。
 * 顺带对比：channel:'chrome'（真 Chrome）vs playwright 自带的 chromium。
 */
import { chromium } from '/Users/jiangcheng/.nvm/versions/node/v20.19.5/lib/node_modules/playwright/node_modules/playwright-core/index.mjs';
import { newPage, goto, settle } from './lib.mjs';

const useRealChrome = process.argv[2] !== '--bundled';
const browser = await chromium.launch(
  useRealChrome ? { channel: 'chrome', headless: true } : { headless: true },
);
browser.on('disconnected', () => console.log('!! BROWSER DISCONNECTED'));
const page = await newPage(browser, { viewport: { width: 1440, height: 900 }, controls: { seed: 'rich' } });
page.on('crash', () => console.log('!! PAGE CRASH'));
await goto(page);
await settle(page, 600);

console.log(`模式：${useRealChrome ? '真 Chrome (channel)' : '自带 chromium'}`);
const t0 = Date.now();
let alive = true;
for (let i = 0; i < 40; i += 1) {
  // 每 1.5 秒动一下：开菜单 → 关菜单
  await page.click('#btn-session-filter').catch(() => {});
  await settle(page, 300);
  await page.click('#btn-session-filter').catch(() => {});
  await settle(page, 1200);
  alive = browser.isConnected();
  if (!alive) {
    console.log(`  第 ${((Date.now() - t0) / 1000).toFixed(1)}s：浏览器没了`);
    break;
  }
}
if (alive) console.log(`  撑到 ${((Date.now() - t0) / 1000).toFixed(1)}s，浏览器还活着`);
await browser.close().catch(() => {});
