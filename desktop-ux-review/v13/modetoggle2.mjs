import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 960, height: 720 } });
await goto(page);
await settle(page, 1500);
const probe = await page.evaluate(() => {
  const btn = document.querySelector('#mode-writing');
  const pill = document.querySelector('#state-pill')?.textContent?.trim();
  const sendDisabled = document.querySelector('#btn-send')?.disabled;
  // 比较按钮是否被重渲染过：给按钮挂个标记，用原生 click 触发
  btn.__probeMark = 1;
  btn.click();
  return { pill, sendDisabled, marked: btn.__probeMark === 1 };
});
await settle(page, 800);
const after = await page.evaluate(() => {
  const btn = document.querySelector('#mode-writing');
  return {
    writingActive: btn?.classList.contains('active'),
    sameNode: btn?.__probeMark === 1,
    head: document.querySelector('.practice-head')?.textContent?.trim().slice(0, 30),
  };
});
console.log('probe:', JSON.stringify(probe));
console.log('after :', JSON.stringify(after));

// 对照：切到一个「无会话」状态再点（新对话按钮 → 新会话后仍是 coach；先开新对话清状态）
await page.click('#btn-new', { timeout: 5000 }).catch((e) => console.log('btn-new fail'));
await settle(page, 1000);
await page.evaluate(() => document.querySelector('#mode-writing')?.click());
await settle(page, 800);
const afterNew = await page.evaluate(() => ({
  writingActive: document.querySelector('#mode-writing')?.classList.contains('active'),
  head: document.querySelector('.practice-head')?.textContent?.trim().slice(0, 30),
}));
console.log('after btn-new:', JSON.stringify(afterNew));
await browser.close();
