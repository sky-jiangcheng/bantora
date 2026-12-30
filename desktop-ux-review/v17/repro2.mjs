/* 复现二：把 check-ui.mjs 的步骤序列原样跑一遍，看浏览器在哪一步没的。 */
import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 1440, height: 900 }, controls: { seed: 'rich' } });
page.on('crash', () => console.log('!! PAGE CRASH'));
page.on('close', () => console.log('!! PAGE CLOSE'));
page.on('console', (m) => { if (m.type() === 'error') console.log(`  [error] ${m.text()}`); });
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).split('\n').slice(0, 3).join(' | ')));
await goto(page);
await settle(page, 600);

const mark = async (label) => {
  console.log(`--- ${label}（浏览器还活着：${browser.isConnected()}）`);
};

await mark('进入多选');
await page.click('#btn-session-select');
await settle(page, 400);

await mark('勾两段');
const ids = await page.evaluate(() =>
  Array.from(document.querySelectorAll('.session-row:not(.pinned)')).slice(0, 2).map((r) => r.dataset.id),
);
await page.click(`.session-row[data-id="${ids[0]}"] .session-main`);
await settle(page, 250);
await page.click(`.session-row[data-id="${ids[1]}"] .session-main`);
await settle(page, 350);

await mark('删除所选');
await page.click('#btn-session-delete-selected');
await settle(page, 900);

await mark('退出多选');
await page.click('#btn-session-select-exit');
await settle(page, 400);

await mark('打开筛选菜单');
await page.click('#btn-session-filter');
await settle(page, 400);

await mark('清理 30 天前');
await page.click('#session-filter-menu [data-cleanup="old"]');
await settle(page, 1000);

await mark('再打开筛选菜单');
await page.click('#btn-session-filter');
await settle(page, 350);

await mark('清空全部');
await page.click('#session-filter-menu [data-cleanup="all"]');
await settle(page, 1000);

console.log('清空后：', JSON.stringify(await page.evaluate(() => ({
  rows: document.querySelectorAll('.session-row').length,
  live: (document.getElementById('live')?.textContent || '').trim(),
}))));
console.log('浏览器还活着吗：', browser.isConnected());
await browser.close().catch(() => {});
console.log('结束');
