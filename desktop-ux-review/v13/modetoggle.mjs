import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();

// A: 启动后立即点
const p1 = await newPage(browser, { viewport: { width: 960, height: 720 } });
await goto(p1);
await settle(p1, 300);
await p1.click('#mode-writing', { timeout: 5000 });
await settle(p1, 600);
const a = await p1.evaluate(() => document.querySelector('#mode-writing')?.classList.contains('active'));
console.log('A 立即点:', a ? '生效' : '未生效');
await p1.click('#mode-writing', { timeout: 5000 });
await settle(p1, 600);
const a2 = await p1.evaluate(() => document.querySelector('#mode-writing')?.classList.contains('active'));
console.log('A 再点一次:', a2 ? '生效' : '未生效');
await p1.context().close();

// B: 等 2.5s 再点
const p2 = await newPage(browser, { viewport: { width: 960, height: 720 } });
await goto(p2);
await settle(p2, 2500);
await p2.click('#mode-writing', { timeout: 5000 });
await settle(p2, 800);
const b = await p2.evaluate(() => ({
  writing: document.querySelector('#mode-writing')?.classList.contains('active'),
  busy: window.__opensayMock?.state ? undefined : undefined,
  head: document.querySelector('.practice-head')?.textContent?.trim().slice(0, 40),
}));
console.log('B 等 2.5s 后点:', JSON.stringify(b));
await p2.context().close();
await browser.close();
