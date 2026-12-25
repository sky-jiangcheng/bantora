import { launch, newPage, goto, settle, APP_URL } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 960, height: 720 } });
page.on('crash', () => console.log('!! PAGE CRASH'));
page.on('pageerror', (e) => console.log('!! pageerror:', String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') console.log('!! console.error:', m.text().slice(0, 200)); });
await goto(page);
await settle(page, 600);
console.log('before role click');
try {
  await page.click('.role-btn:has-text("妈妈")', { timeout: 8000 });
  await settle(page, 400);
  console.log('after role click OK');
} catch (e) { console.log('role click fail:', String(e).split('\n')[0]); }
await browser.close();
