/* 复现三：只做「筛选菜单 → 清理 30 天前 → 再开菜单 → 清空全部」，逐点打标记。 */
import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 1440, height: 900 }, controls: { seed: 'rich' } });
page.on('crash', () => console.log('!! PAGE CRASH'));
page.on('close', () => console.log('!! PAGE CLOSE'));
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).split('\n').slice(0, 3).join(' | ')));
await goto(page);
await settle(page, 600);

const menuOpen = () => page.evaluate(() => !document.getElementById('session-filter-menu')?.classList.contains('hidden'));
const alive = () => browser.isConnected();

console.log('会话数：', await page.evaluate(() => document.querySelectorAll('.session-row').length));

console.log('1) 开菜单');
await page.click('#btn-session-filter');
await settle(page, 400);
console.log('   菜单开着吗：', await menuOpen());

console.log('2) 点「清理 30 天前」');
await page.click('#session-filter-menu [data-cleanup="old"]');
await settle(page, 1000);
console.log('   菜单还开着吗：', await menuOpen(), '会话数：', await page.evaluate(() => document.querySelectorAll('.session-row').length));

console.log('3) 再点筛选按钮（想重新开菜单）');
await page.click('#btn-session-filter');
await settle(page, 400);
console.log('   菜单开着吗：', await menuOpen());

console.log('4) 点「清空全部」');
await page.click('#session-filter-menu [data-cleanup="all"]', { timeout: 5000 }).catch((e) => console.log('   点击失败：', String(e).split('\n')[0]));
await settle(page, 1000);
console.log('   会话数：', await page.evaluate(() => document.querySelectorAll('.session-row').length).catch(() => '页面没了'));
console.log('   浏览器还活着吗：', alive());
await browser.close().catch(() => {});
console.log('结束');
