/* v17 补测 C：窄窗 720×560 下的批量条。
 *
 * 窄窗（<900px）侧栏会自动折叠，所以这里先把折叠状态钉死成「展开」，
 * 否则量到的是被隐藏的元素，等于没测。
 */
import { chromium } from '/Users/jiangcheng/.nvm/versions/node/v20.19.5/lib/node_modules/playwright/node_modules/playwright-core/index.mjs';
import { APP_URL, mockSrc } from './lib.mjs';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const SHOTS = path.join(ROOT, 'shots');
const failures = [];

function check(label, ok, detail = '') {
  if (ok) console.log(`  ✓ ${label}`);
  else {
    failures.push(`${label}${detail ? ` —— ${detail}` : ''}`);
    console.log(`  ✗ ${label}${detail ? ` —— ${detail}` : ''}`);
  }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({
  viewport: { width: 720, height: 560 },
  locale: 'zh-CN',
  timezoneId: 'Asia/Shanghai',
  deviceScaleFactor: 1,
});
await context.addInitScript((src) => {
  localStorage.setItem('sololexis.sidebarCollapsed', '0');
  // eslint-disable-next-line no-new-func
  new Function(src)();
}, mockSrc);
const page = await context.newPage();
page.on('dialog', async (d) => d.accept());
await page.goto(APP_URL, { waitUntil: 'load' });
await page.waitForSelector('#btn-new', { timeout: 10000 });
await page.waitForTimeout(500);

await page.click('#btn-session-select');
await page.waitForTimeout(600);

const geo = await page.evaluate(() => {
  const bulk = document.getElementById('session-bulk');
  const list = document.getElementById('session-list');
  const bulkRect = bulk.getBoundingClientRect();
  const listRect = list.getBoundingClientRect();
  const btns = Array.from(bulk.querySelectorAll('button')).map((b) => {
    const r = b.getBoundingClientRect();
    return {
      text: (b.textContent || '').trim(),
      clipped: b.scrollWidth > b.clientWidth + 2,
      w: Math.round(r.width),
      h: Math.round(r.height),
      right: Math.round(r.right),
    };
  });
  return {
    bulkVisible: bulkRect.width > 0 && bulkRect.height > 0,
    bulkBottom: Math.round(bulkRect.bottom),
    listTop: Math.round(listRect.top),
    btns,
    vw: window.innerWidth,
    sidebarVisible: getComputedStyle(document.querySelector('.sidebar')).display !== 'none',
  };
});

console.log('窄窗实测：', JSON.stringify(geo, null, 2));
check('侧栏是展开的', geo.sidebarVisible === true, String(geo.sidebarVisible));
check('批量条可见', geo.bulkVisible === true, JSON.stringify(geo));
check('批量条不压住列表', geo.bulkBottom <= geo.listTop + 1, JSON.stringify(geo));
check('批量条按钮文字完整', geo.btns.every((b) => !b.clipped), JSON.stringify(geo.btns));
check('批量条按钮不横向溢出', geo.btns.every((b) => b.right <= geo.vw), JSON.stringify(geo.btns));
check('批量条按钮够大（≥24px）', geo.btns.every((b) => b.h >= 24), JSON.stringify(geo.btns));

await page.screenshot({ path: path.join(SHOTS, 'C1-narrow-720.png') });

fs.writeFileSync(path.join(ROOT, 'checks-narrow.json'), JSON.stringify({ geo, failures }, null, 2));
await browser.close();
console.log(failures.length ? `\n✗ ${failures.join('；')}` : '\n✓ 窄窗断言全部通过');
process.exit(failures.length ? 1 : 0);
