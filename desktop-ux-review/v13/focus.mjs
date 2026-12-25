import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 960, height: 720 } });
await goto(page);
await settle(page, 600);

// 1) 收起态下 Tab，焦点会不会跑进收起的 details 内容里
const tabs = [];
for (let i = 0; i < 18; i += 1) {
  await page.keyboard.press('Tab');
  const f = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return null;
    let path = el.tagName.toLowerCase();
    if (el.id) path += `#${el.id}`;
    else if (typeof el.className === 'string' && el.className) path += `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`;
    const r = el.getBoundingClientRect();
    let hidden = r.width === 0;
    let node = el;
    while (node && node !== document.body) {
      const det = node.tagName === 'DETAILS' && !node.open;
      if (det) { hidden = true; break; }
      node = node.parentElement;
    }
    return { path, text: (el.textContent || '').trim().slice(0, 16), insideClosedDetails: hidden, y: Math.round(r.y) };
  });
  if (f) tabs.push(f);
}
const leaked = tabs.filter((t) => t.insideClosedDetails);
console.log('tab sequence:', tabs.map((t) => t.path).join(' | '));
console.log('focus leaked into closed details:', leaked.length, JSON.stringify(leaked.slice(0, 5)));

// 2) 展开 details 后截图
await page.evaluate(() => document.querySelector('.welcome-more')?.setAttribute('open', ''));
await page.evaluate(() => document.querySelector('.welcome-more')?.scrollIntoView({ block: 'center' }));
await settle(page, 400);
await page.screenshot({ path: 'shots/probe-welcome-open.png' });
console.log('open shot saved');
await browser.close();
