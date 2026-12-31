/* v17 补测 B1：侧栏多选批量条的版面。
 *
 * 「已选 N 项」以前和三颗按钮挤在同一行，侧栏只有 239px，计数被压到 0 宽，
 * 用户看不见自己选了几项。这里量出来：计数必须可见、单独占一行、
 * 不被按钮压住；两颗按钮各占一格、互不重叠、触摸目标够大。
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
  await settle(page, 400);

  await step(page, '多选批量条：计数看得见、按钮不挤', async () => {
    await page.click('#btn-session-select');
    await settle(page, 300);
    const m = await page.evaluate(() => {
      const box = (el) => {
        const b = el.getBoundingClientRect();
        return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom };
      };
      const count = document.getElementById('session-bulk-count');
      const all = document.getElementById('btn-session-select-all');
      const del = document.getElementById('btn-session-delete-selected');
      const exit = document.getElementById('btn-session-select-exit');
      const bar = document.getElementById('session-bulk');
      return {
        shown: !bar.classList.contains('hidden'),
        countText: count.textContent.trim(),
        count: box(count),
        countScrollW: count.scrollWidth,
        countClientW: count.clientWidth,
        all: box(all),
        del: box(del),
        exit: box(exit),
        delDisabled: del.disabled,
        moreVisible: (() => {
          const more = document.querySelector('.session-row .row-more');
          return more ? getComputedStyle(more).display !== 'none' : null;
        })(),
      };
    });
    check('批量条出现了', m.shown === true, String(m.shown));
    check('计数不是 0 宽', m.count.w >= 40, `宽 ${m.count.w.toFixed(1)}px`);
    check('计数文本没被截断', m.countScrollW <= m.countClientW + 1, `scrollW=${m.countScrollW} clientW=${m.countClientW}`);
    check('计数有内容', /\d/.test(m.countText), m.countText);
    check('计数单独占一行（不与按钮同排）', m.count.bottom <= m.all.y + 1, `count.bottom=${m.count.bottom.toFixed(1)} all.y=${m.all.y.toFixed(1)}`);
    check('计数没被按钮压住', m.count.right <= m.exit.x + 1, `count.right=${m.count.right.toFixed(1)} exit.x=${m.exit.x.toFixed(1)}`);
    check('全选按钮够大', m.all.w >= 64 && m.all.h >= 28, `${m.all.w.toFixed(1)}x${m.all.h.toFixed(1)}`);
    check('删除按钮够大', m.del.w >= 72 && m.del.h >= 28, `${m.del.w.toFixed(1)}x${m.del.h.toFixed(1)}`);
    check('两颗按钮不重叠', m.all.right <= m.del.x + 1, `all.right=${m.all.right.toFixed(1)} del.x=${m.del.x.toFixed(1)}`);
    check('没选时删除按钮是禁用的', m.delDisabled === true, String(m.delDisabled));
    check('多选时每行的「更多」收起来了', m.moreVisible === false, String(m.moreVisible));
  });
  await shot(page, 'B1-bulk-bar', '多选批量条：计数独占一行，两颗按钮并排');

  await step(page, '勾选两段：计数跟着变、删除按钮解禁', async () => {
    const rows = await page.$$('#session-list .session-row .session-main');
    await rows[0].click();
    await settle(page, 150);
    await rows[1].click();
    await settle(page, 250);
    const m = await page.evaluate(() => ({
      text: document.getElementById('session-bulk-count').textContent.trim(),
      checked: document.querySelectorAll('.session-check:checked').length,
      delDisabled: document.getElementById('btn-session-delete-selected').disabled,
    }));
    check('计数跟着勾选变', /2/.test(m.text), m.text);
    check('两颗勾选框都勾上了', m.checked === 2, String(m.checked));
    check('删除按钮解禁了', m.delDisabled === false, String(m.delDisabled));
  });
  await shot(page, 'B2-bulk-selected', '勾选两段之后：计数变成 2，删除按钮解禁');

  save();
  await browser.close();

  console.log('\n步骤：');
  for (const s of results.steps) console.log(`  ${s.ok ? 'OK  ' : 'FAIL'} ${s.label}${s.ok ? '' : ` → ${s.error}`}`);
  if (failures.length) {
    console.error(`\n断言失败 ${failures.length} 条：`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log('\n批量条版面断言全部通过。');
}

run().catch((e) => {
  console.error('!! 核验中断：', String(e).split('\n').slice(0, 3).join(' | '));
  process.exitCode = 1;
});
