import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 960, height: 720 } });
page.on('crash', () => console.log('!! PAGE CRASH'));
page.on('pageerror', (e) => console.log('!! pageerror:', String(e).slice(0, 200)));
await goto(page);
await settle(page, 500);
await page.evaluate(() => { window.__opensayMock.controls.nextTotals = [84, 92]; });
await page.evaluate(() => document.querySelector('.welcome-more')?.setAttribute('open', ''));
await page.click('.chip >> nth=0', { timeout: 8000 });
await page.fill('#input', 'Last weekend I go to park with friend.');
await page.press('#input', 'Enter');
await settle(page, 1000);
console.log('step A done');
await page.click('#tab-timeline', { timeout: 8000 });
await settle(page, 500);
console.log('step B done (timeline open)');
const counts = await page.evaluate(() => ({
  rows: document.querySelectorAll('.tl-row').length,
  points: document.querySelectorAll('.tl-point').length,
  circles: document.querySelectorAll('circle').length,
  svgs: document.querySelectorAll('svg').length,
}));
console.log('dom counts:', JSON.stringify(counts));
await page.screenshot({ path: 'shots/probe-tl-1.png' });
console.log('shot 1 ok');
const row = await page.$('.tl-row');
if (row) {
  await row.click({ timeout: 5000 }).catch((e) => console.log('row click fail:', String(e).split('\n')[0]));
  await settle(page, 400);
  console.log('row clicked');
}
await page.screenshot({ path: 'shots/probe-tl-2.png' });
console.log('shot 2 ok');
const pt = await page.$('.tl-point, svg circle');
if (pt) {
  await pt.click({ timeout: 5000, force: true }).catch((e) => console.log('point click fail:', String(e).split('\n')[0]));
  await settle(page, 400);
  console.log('point clicked');
}
await page.screenshot({ path: 'shots/probe-tl-3.png' });
console.log('shot 3 ok');
await browser.close();
console.log('closed cleanly');
