/* v13：dump 新 UI 的可交互元素清单，供设计巡检场景。 */
import { launch, newPage, APP_URL } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 960, height: 720 } });
await page.goto(APP_URL, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);

const dump = await page.evaluate(() => {
  const out = [];
  const desc = (el) => {
    const r = el.getBoundingClientRect();
    const tag = el.tagName.toLowerCase();
    const id = el.id ? `#${el.id}` : '';
    const cls = el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
    const txt = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${tag}${id}${cls} [${Math.round(r.width)}x${Math.round(r.height)}] "${txt}"`;
  };
  const roots = ['#app', 'body'];
  for (const sel of ['header', 'nav', 'aside', 'main', 'section', 'button', '[role=button]', '[role=tab]', '[role=radio]', 'input', 'select', 'textarea', 'a']) {
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      out.push(desc(el));
    }
  }
  return [...new Set(out)];
});
console.log(dump.join('\n'));
await browser.close();
