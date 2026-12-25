/* 定位「点了哪个导航项之后页面就没了」。 */
import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 1440, height: 900 } });
await goto(page);

const nav = await page.evaluate(() =>
  Array.from(document.querySelectorAll('[role="tab"], .viewtab, .nav-item, .rail-item'))
    .filter((el) => getComputedStyle(el).display !== 'none')
    .map((el) => ({ id: el.id || '', label: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 20) })),
);
console.log('nav:', nav.map((n) => `${n.id}[${n.label}]`).join(' '));

for (const item of nav) {
  if (!item.id) continue;
  let state = 'ok';
  try {
    await page.click(`#${item.id}`, { timeout: 5000 });
    await settle(page, 500);
    await page.evaluate(() => document.title);
  } catch (e) {
    state = `ERR ${String(e).split('\n')[0].slice(0, 100)}`;
  }
  const closed = page.isClosed();
  console.log(`click ${item.id} [${item.label}] -> ${state}${closed ? ' (PAGE CLOSED)' : ''}`);
  if (closed) {
    console.log('console log tail:', page.__log.console.slice(-8));
    console.log('errors:', page.__log.errors.slice(-4));
    break;
  }
}
await browser.close().catch(() => {});
