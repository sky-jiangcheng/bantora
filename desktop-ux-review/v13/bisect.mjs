import { launch, newPage, goto, settle, shot } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 960, height: 720 } });
page.on('crash', () => console.log('!! PAGE CRASH'));
page.on('pageerror', (e) => console.log('!! pageerror:', String(e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error') console.log('!! console.error:', m.text().slice(0, 300)); });
await goto(page);
await settle(page, 500);
console.log('t1: goto done');
await page.screenshot({ path: 'shots/probe-t1.png' });
console.log('t1: shot done');
try {
  await page.click('.welcome .role-picker .role-btn:has-text("妈妈")', { timeout: 8000 });
  console.log('t2: click mum done');
} catch (e) { console.log('t2 click fail:', String(e).split('\n')[0]); }
await settle(page, 400);
console.log('t2: settled');
await page.screenshot({ path: 'shots/probe-t2.png' });
console.log('t2: shot done');
try {
  await page.click('#btn-role', { timeout: 8000 });
  console.log('t3: click btn-role done');
} catch (e) { console.log('t3 click fail:', String(e).split('\n')[0]); }
await settle(page, 400);
await page.screenshot({ path: 'shots/probe-t3.png' });
console.log('t3: done');
await browser.close();
console.log('closed cleanly');
