import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 960, height: 720 } });
page.on('pageerror', (e) => console.log('!! pageerror:', String(e).slice(0, 200)));
await goto(page);
await settle(page, 500);
await page.evaluate(() => { window.__opensayMock.controls.articleTotal = 86; });

// 点写作模式
await page.click('#mode-writing', { timeout: 8000 });
await settle(page, 400);
const modeState = await page.evaluate(() => ({
  writingActive: document.querySelector('#mode-writing')?.classList.contains('active'),
  coachActive: document.querySelector('#mode-coach')?.classList.contains('active'),
  langSwitchHidden: document.querySelector('#input-lang-switch')?.classList.contains('hidden'),
  placeholder: document.querySelector('#input')?.placeholder,
  viewHead: document.querySelector('.practice-head')?.textContent?.trim().slice(0, 60),
}));
console.log('after click writing:', JSON.stringify(modeState, null, 2));
await page.screenshot({ path: 'shots/probe-writing-mode.png' });

// 发短文
await page.fill('#input', 'My weekend was very good. I go to park with friend. We eat sandwich and drink coke.');
await page.press('#input', 'Enter');
await settle(page, 1500);
await page.screenshot({ path: 'shots/probe-writing-draft.png' });
const card = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.writing-card, .writing-draft, [class*=writing]')];
  return cards.map((c) => ({
    cls: c.className?.toString().slice(0, 40),
    text: c.textContent?.trim().slice(0, 100),
    buttons: [...c.querySelectorAll('button')].map((b) => `${b.textContent.trim().slice(0, 12)}${b.classList.contains('hidden') ? '(hidden)' : ''}`),
  }));
});
console.log('writing cards:', JSON.stringify(card, null, 2));
const btnArticle = await page.evaluate(() => {
  const b = document.querySelector('#btn-article');
  return b ? { hidden: b.classList.contains('hidden'), visible: b.getBoundingClientRect().width > 0 } : null;
});
console.log('#btn-article:', JSON.stringify(btnArticle));
await browser.close();
