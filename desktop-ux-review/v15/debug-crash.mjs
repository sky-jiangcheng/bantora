/* 抓 Chrome 崩溃现场：监听 crash 事件 + 崩溃前后的页面状态。 */
import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 1440, height: 900 } });
page.on('crash', () => console.log('!! PAGE CRASH EVENT !!'));
await goto(page);

const click = async (id) => {
  try {
    await page.click(`#${id}`, { timeout: 4000 });
    return 'ok';
  } catch (e) {
    return `err ${String(e).split('\n')[0].slice(0, 70)}`;
  }
};

for (const id of ['tab-practice', 'tab-review', 'tab-growth', 'tab-settings']) {
  console.log(id, await click(id));
}
for (const id of ['settings-tab-model', 'settings-tab-practice', 'settings-tab-voice', 'settings-tab-appearance', 'settings-tab-sync', 'settings-tab-data']) {
  console.log(id, await click(id));
  if (page.isClosed()) break;
}
console.log('--- 准备点 dict ---');
console.log('dict-tab-word', await click('dict-tab-word'));
console.log('closed?', page.isClosed());

// 看一眼数据分区里有什么
if (!page.isClosed()) {
  const info = await page.evaluate(() => {
    const sec = document.querySelector('.settings-section[data-section="data"]');
    return {
      html: (sec?.innerHTML ?? '').slice(0, 400),
      nodes: sec ? sec.querySelectorAll('*').length : 0,
    };
  });
  console.log(JSON.stringify(info, null, 2));
}
await browser.close().catch(() => {});
