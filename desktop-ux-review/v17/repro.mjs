/* 最小复现：清空全部会话这一步，浏览器进程为什么没了。 */
import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 1440, height: 900 }, controls: { seed: 'rich' } });
page.on('crash', () => console.log('!! PAGE CRASH'));
page.on('close', () => console.log('!! PAGE CLOSE'));
page.on('console', (m) => console.log(`  [${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).split('\n').slice(0, 3).join(' | ')));
await goto(page);
await settle(page, 600);

console.log('会话数：', await page.evaluate(() => document.querySelectorAll('.session-row').length));

await page.click('#btn-session-filter');
await settle(page, 400);
console.log('点击「清空全部会话」…');
await page.click('#session-filter-menu [data-cleanup="all"]');
console.log('已点击，等 1.2s');
await settle(page, 1200);

const state = await page.evaluate(() => ({
  rows: document.querySelectorAll('.session-row').length,
  live: (document.getElementById('live')?.textContent || '').trim(),
}));
console.log('清理后：', JSON.stringify(state));
console.log('浏览器还活着吗：', browser.isConnected());
await browser.close().catch(() => {});
console.log('结束');
