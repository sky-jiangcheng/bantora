import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 960, height: 720 } });
await goto(page);
await settle(page, 600);
const info = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.welcome .role-picker .role-btn')];
  return btns.map((btn) => {
    const r = btn.getBoundingClientRect();
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    const details = btn.closest('details');
    const dcs = details ? { open: details.open, h: Math.round(details.getBoundingClientRect().height) } : null;
    return {
      text: btn.textContent.trim().slice(0, 16),
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      inViewport: r.y >= 0 && r.y + r.height <= window.innerHeight,
      hit: hit === btn || btn.contains(hit) ? 'self' : hit ? `${hit.tagName.toLowerCase()}.${String(hit.className).slice(0, 28)}` : 'null',
      detailsState: dcs,
    };
  });
});
console.log(JSON.stringify(info, null, 2));
await browser.close();
