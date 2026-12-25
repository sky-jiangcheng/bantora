import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 960, height: 720 } });
await goto(page);
await settle(page, 500);
const tiny = await page.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('');
    if (!text) continue;
    const fs = parseFloat(cs.fontSize);
    if (fs >= 12) continue;
    const color = cs.color;
    const bg = cs.backgroundColor;
    out.push({ text: text.slice(0, 22), fontSize: fs, lineHeight: cs.lineHeight, color, bg, cls: el.className?.toString().slice(0, 30) });
  }
  return out;
});
console.log(JSON.stringify(tiny, null, 2));
await browser.close();
