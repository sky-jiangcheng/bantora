/* 复现「发一句之后页面消失」。 */
import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 1440, height: 900 } });
page.on('crash', () => console.log('!! CRASH EVENT'));
page.on('close', () => console.log('!! PAGE CLOSE EVENT'));
await goto(page);

console.log('--- 检查关键节点是否存在 ---');
console.log(
  await page.evaluate(() => ({
    input: !!document.querySelector('#input'),
    send: !!document.querySelector('#btn-send'),
    messages: !!document.querySelector('#messages'),
    ctxRoleArt: document.querySelector('.ctx-role-art')?.innerHTML.slice(0, 80) ?? null,
    ctxArtBox: (() => {
      const el = document.querySelector('.ctx-role-art');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return `${Math.round(r.width)}x${Math.round(r.height)}`;
    })(),
  })),
);

console.log('--- 填入并回车 ---');
try {
  await page.fill('#input', 'Hey, how was your weekend?');
  console.log('filled');
  await page.press('#input', 'Enter');
  console.log('pressed');
  await settle(page, 2500);
  console.log('settled');
} catch (e) {
  console.log('err:', String(e).split('\n')[0].slice(0, 120));
}
console.log('closed?', page.isClosed());
console.log('console tail:', page.__log.console.slice(-12));
console.log('pageerrors:', page.__log.errors.slice(-6));
console.log('failed requests:', page.__log.failed.slice(-6));
await browser.close().catch(() => {});
