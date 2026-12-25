/* 单独复现「页面消失」：分步骤走，每步截图 + 报告页面存活。 */
import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 1440, height: 900 } });
await goto(page);

const state = async (tag) => {
  const closed = page.isClosed();
  let extra = '';
  if (!closed) {
    extra = await page
      .evaluate(() => {
        const vis = Array.from(document.querySelectorAll('.view')).filter(
          (v) => !v.classList.contains('hidden') && v.getBoundingClientRect().height > 0,
        );
        return `view=${vis.map((v) => v.id).join(',')} dictHidden=${document.querySelector('#dict-panel')?.classList.contains('hidden')}`;
      })
      .catch((e) => `eval failed: ${e}`);
  }
  console.log(`${tag}: closed=${closed} ${extra}`);
  return closed;
};

await state('启动');

// 1) 直接点查词 tab（面板未打开）
console.log('--- 直接点 #dict-tab-word ---');
try {
  await page.click('#dict-tab-word', { timeout: 3000 });
  console.log('clicked');
} catch (e) {
  console.log('click err:', String(e).split('\n')[0].slice(0, 90));
}
await state('点完 dict-tab-word');

// 2) 打开查词面板再点
console.log('--- 打开查词面板 ---');
try {
  await page.click('#btn-dict', { timeout: 3000 });
  console.log('btn-dict clicked');
} catch (e) {
  console.log('btn-dict err:', String(e).split('\n')[0].slice(0, 90));
}
await state('打开后');

console.log('console tail:', page.__log.console.slice(-10));
console.log('pageerrors:', page.__log.errors.slice(-5));
await browser.close().catch(() => {});
