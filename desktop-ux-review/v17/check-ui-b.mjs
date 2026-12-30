/* v17 补测 B：设置页记忆面板（条数 + 整理档案）+ 窄窗 720×560。
 *
 * 同样是从 check-ui.mjs 拆出来的短脚本（Chrome 活不过 30 秒）。
 */
import { launch, newPage, goto, shot, step, settle, results, save } from './lib.mjs';

const failures = [];

function check(label, ok, detail = '') {
  if (ok) console.log(`  ✓ ${label}`);
  else {
    failures.push(`${label}${detail ? ` —— ${detail}` : ''}`);
    console.log(`  ✗ ${label}${detail ? ` —— ${detail}` : ''}`);
  }
}

async function run() {
  const browser = await launch();
  const page = await newPage(browser, { viewport: { width: 1440, height: 900 }, controls: { seed: 'rich' } });
  await goto(page);
  await settle(page, 600);

  await step(page, '记忆面板显示条数', async () => {
    await page.click('#tab-settings');
    await settle(page, 900);
    await page.click('#settings-tab-practice');
    await settle(page, 900);

    const state = await page.evaluate(() => ({
      count: (document.getElementById('f-memory-count')?.textContent || '').trim(),
      rows: document.querySelectorAll('#f-memories .memory-row').length,
      compactVisible: (() => {
        const el = document.getElementById('btn-memory-compact');
        if (!el) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      })(),
      compactText: (document.getElementById('btn-memory-compact')?.textContent || '').trim(),
    }));
    check('条数分 AI 与手写两栏', /AI/.test(state.count) && /\d/.test(state.count), state.count);
    check('记忆列表有内容', state.rows > 0, `${state.rows} 行`);
    check('「整理档案」按钮可见', state.compactVisible === true, JSON.stringify(state));
    check('「整理档案」按钮有文案', state.compactText.length > 0, state.compactText);
  });
  await shot(page, 'B1-memory-panel', '设置 → 练习分区：记忆面板有条数与「整理档案」');

  await step(page, '整理档案能去重', async () => {
    const before = await page.evaluate(() => ({
      rows: document.querySelectorAll('#f-memories .memory-row').length,
      count: (document.getElementById('f-memory-count')?.textContent || '').trim(),
    }));

    await page.click('#btn-memory-compact');
    await settle(page, 1200);

    const after = await page.evaluate(() => ({
      rows: document.querySelectorAll('#f-memories .memory-row').length,
      count: (document.getElementById('f-memory-count')?.textContent || '').trim(),
      toast: (document.querySelector('#messages .msg-system:last-child')?.textContent || '').trim(),
    }));
    check('整理后条数没有变多', after.rows <= before.rows, `整理前 ${before.rows} 整理后 ${after.rows}`);
    check('重复的 AI 记忆被去掉了', after.rows < before.rows, `整理前 ${before.rows} 整理后 ${after.rows}`);
    check('界面回报了整理结果', after.toast.length > 0, after.toast);
    check('条数跟着更新', after.count !== before.count, `${before.count} → ${after.count}`);
  });
  await shot(page, 'B2-after-compact', '整理档案之后：重复的 AI 记忆被去重');

  await step(page, '记忆面板版面体检', async () => {
    const geo = await page.evaluate(() => {
      const head = document.querySelector('.memory-head').getBoundingClientRect();
      const list = document.getElementById('f-memories').getBoundingClientRect();
      const btn = document.getElementById('btn-memory-compact').getBoundingClientRect();
      const count = document.getElementById('f-memory-count');
      return {
        headBottom: Math.round(head.bottom),
        listTop: Math.round(list.top),
        btnW: Math.round(btn.width),
        btnH: Math.round(btn.height),
        countClipped: count ? count.scrollWidth > count.clientWidth + 2 : true,
        countRight: count ? Math.round(count.getBoundingClientRect().right) : 0,
        btnLeft: Math.round(btn.left),
      };
    });
    check('条数与按钮不压住列表', geo.headBottom <= geo.listTop + 1, JSON.stringify(geo));
    check('「整理档案」按钮够大（≥24px）', geo.btnH >= 24 && geo.btnW >= 24, JSON.stringify(geo));
    check('条数文字没被截断', geo.countClipped === false, JSON.stringify(geo));
    check('条数与按钮不重叠', geo.countRight <= geo.btnLeft + 1, JSON.stringify(geo));
  });

  await step(page, '窄窗 720×560 下批量条仍可用', async () => {
    await page.setViewportSize({ width: 720, height: 560 });
    await settle(page, 800);
    await page.click('#tab-practice');
    await settle(page, 700);
    await page.click('#btn-session-select');
    await settle(page, 600);
    const geo = await page.evaluate(() => {
      const bulk = document.getElementById('session-bulk').getBoundingClientRect();
      const list = document.getElementById('session-list').getBoundingClientRect();
      const btns = Array.from(document.querySelectorAll('#session-bulk button')).map((b) => {
        const r = b.getBoundingClientRect();
        return {
          text: (b.textContent || '').trim(),
          clipped: b.scrollWidth > b.clientWidth + 2,
          w: Math.round(r.width),
          h: Math.round(r.height),
          right: Math.round(r.right),
        };
      });
      return { bulkBottom: Math.round(bulk.bottom), listTop: Math.round(list.top), btns, vw: window.innerWidth };
    });
    check('窄窗下批量条仍不压住列表', geo.bulkBottom <= geo.listTop + 1, JSON.stringify(geo));
    check('窄窗下批量条按钮文字完整', geo.btns.every((b) => !b.clipped), JSON.stringify(geo.btns));
    check('窄窗下批量条按钮不横向溢出', geo.btns.every((b) => b.right <= geo.vw), JSON.stringify(geo.btns));
  });
  await shot(page, 'B3-narrow-720', '窄窗 720×560：批量条仍完整');

  save();
  await browser.close();

  console.log('\n步骤：');
  for (const s of results.steps) console.log(`  ${s.ok ? 'OK  ' : 'FAIL'} ${s.label}${s.ok ? '' : ` → ${s.error}`}`);
  if (failures.length) {
    console.error(`\n断言失败 ${failures.length} 条：`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log('\n记忆面板与窄窗断言全部通过。');
}

run().catch((e) => {
  console.error('!! 核验中断：', String(e).split('\n').slice(0, 3).join(' | '));
  process.exitCode = 1;
});
