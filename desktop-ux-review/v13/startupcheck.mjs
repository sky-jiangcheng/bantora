import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 960, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 200)); });
await goto(page);
await settle(page, 1800);
console.log('=== errors during startup ===');
console.log(errs.length ? errs.join('\n') : '(none)');

// 恢复的会话是哪个？状态机快照？
const st = await page.evaluate(() => {
  const mock = window.__opensayMock?.state;
  return {
    machineState: mock?.machine?.state,
    machineSessionId: mock?.machine?.sessionId,
    sessionsCount: mock?.db?.sessions?.length,
    firstSessionTopic: mock?.db?.sessions?.[0]?.topic,
    titlebar: document.querySelector('#topic-title')?.textContent?.trim(),
    calls: (window.__opensayMock?.calls ?? []).filter((c) => /restore|snapshot|history|open/.test(c.cmd)).map((c) => c.cmd).slice(0, 12),
  };
});
console.log('state:', JSON.stringify(st, null, 2));
await browser.close();
