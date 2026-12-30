/* v17 定向核验：会话批量删除 / 一键清理 / 记忆压缩入口。
 *
 * 这轮只查本轮新增的三件事，逐条给断言，不靠肉眼：
 *   1) 多选模式：勾选框出现、点整行=勾选、批量条显示已选数、删除所选一次事务删完；
 *   2) 一键清理：「清理 30 天前」保留置顶、「清空全部」连置顶一起清；
 *   3) 设置页记忆面板：条数（AI/手写分列）+「整理档案」按钮能压回上限。
 *
 * 用法：
 *   cd frontend && npm run build && npx vite preview --port 5178 --strictPort &
 *   cd desktop-ux-review/v17 && node check-ui.mjs
 */
import { launch, newPage, goto, shot, step, settle, results, save } from './lib.mjs';

const failures = [];

function check(label, ok, detail = '') {
  if (ok) {
    console.log(`  ✓ ${label}`);
  } else {
    failures.push(`${label}${detail ? ` —— ${detail}` : ''}`);
    console.log(`  ✗ ${label}${detail ? ` —— ${detail}` : ''}`);
  }
}

async function run() {
  const browser = await launch();
  const page = await newPage(browser, { viewport: { width: 1440, height: 900 }, controls: { seed: 'rich' } });
  await goto(page);
  await settle(page, 600);

  // --- 1. 多选模式：勾选框与批量条 -------------------------------------------
  await step(page, '进入多选模式', async () => {
    const before = await page.evaluate(() => document.querySelectorAll('.session-check').length);
    check('未进入多选时没有勾选框', before === 0, `找到 ${before} 个`);

    await page.click('#btn-session-select');
    await settle(page, 400);

    const state = await page.evaluate(() => ({
      checks: document.querySelectorAll('.session-check').length,
      rows: document.querySelectorAll('.session-row').length,
      bulkHidden: document.getElementById('session-bulk')?.classList.contains('hidden'),
      pressed: document.getElementById('btn-session-select')?.getAttribute('aria-pressed'),
      bulkVisible: (() => {
        const el = document.getElementById('session-bulk');
        if (!el) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      })(),
    }));
    check('每行前面都有勾选框', state.checks === state.rows && state.rows > 0, JSON.stringify(state));
    check('批量条出现了', state.bulkHidden === false && state.bulkVisible === true, JSON.stringify(state));
    check('多选开关标记为已按下', state.pressed === 'true', String(state.pressed));
  });
  await shot(page, '01-select-mode', '多选模式：每行前面出现勾选框，侧栏出现批量条');

  await step(page, '勾选两段会话', async () => {
    // 只勾未置顶的两段：置顶的后面要留着验证「清理保留置顶」。
    const ids = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.session-row:not(.pinned)')).slice(0, 2).map((r) => r.dataset.id),
    );
    check('有两段未置顶的会话可勾', ids.length === 2, JSON.stringify(ids));
    // 点整行 = 勾选（多选模式下不该打开会话）。
    await page.click(`.session-row[data-id="${ids[0]}"] .session-main`);
    await settle(page, 250);
    await page.click(`.session-row[data-id="${ids[1]}"] .session-main`);
    await settle(page, 350);

    const state = await page.evaluate(() => ({
      checked: document.querySelectorAll('.session-check:checked').length,
      count: (document.getElementById('session-bulk-count')?.textContent || '').trim(),
      welcome: !!document.querySelector('.welcome'),
      messages: document.querySelectorAll('#messages .msg').length,
    }));
    check('点整行勾上了两段', state.checked === 2, `勾上 ${state.checked} 段`);
    check('批量条显示已选数', /2/.test(state.count), state.count);
    check('多选模式下点整行没有打开会话', state.welcome === true && state.messages === 0, JSON.stringify(state));
  });
  await shot(page, '02-two-selected', '勾选两段会话：批量条显示已选 2 项');

  await step(page, '批量条不与列表重叠', async () => {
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
        };
      });
      return { bulkBottom: Math.round(bulk.bottom), listTop: Math.round(list.top), btns };
    });
    check('批量条底边不越过列表顶边', geo.bulkBottom <= geo.listTop + 1, JSON.stringify(geo));
    check('批量条按钮文字没被截断', geo.btns.every((b) => !b.clipped), JSON.stringify(geo.btns));
    check('批量条按钮够大（≥24px）', geo.btns.every((b) => b.h >= 24 && b.w >= 24), JSON.stringify(geo.btns));
  });

  await step(page, '删除所选', async () => {
    const before = await page.evaluate(() => document.querySelectorAll('.session-row').length);
    // lib.mjs 已经注册了全局 dialog handler（自动 accept），这里不再重复 accept，
    // 只读它记下来的确认文案，确认弹窗问对了问题。
    const dialogsBefore = page.__log.dialogs.length;
    await page.click('#btn-session-delete-selected');
    await settle(page, 900);
    const lastDialog = page.__log.dialogs.slice(dialogsBefore).join(' | ');

    const after = await page.evaluate(() => ({
      rows: document.querySelectorAll('.session-row').length,
      checked: document.querySelectorAll('.session-check:checked').length,
      delDisabled: document.getElementById('btn-session-delete-selected')?.disabled,
      toast: (document.getElementById('live')?.textContent || '').trim(),
    }));
    check('列表少了两段', after.rows === before - 2, `删前 ${before} 删后 ${after.rows}`);
    check('勾选状态清空了', after.checked === 0, `还剩 ${after.checked} 个勾上`);
    check('「删除所选」在无选中时禁用', after.delDisabled === true, String(after.delDisabled));
    check('界面回报了删除结果', after.toast.length > 0, after.toast);
    check('删前问过「删除选中几段」', /2/.test(lastDialog), lastDialog);
  });
  await shot(page, '03-after-bulk-delete', '批量删除之后：列表只剩剩下的会话');

  await step(page, '退出多选', async () => {
    await page.click('#btn-session-select-exit');
    await settle(page, 400);
    const state = await page.evaluate(() => ({
      checks: document.querySelectorAll('.session-check').length,
      bulkHidden: document.getElementById('session-bulk')?.classList.contains('hidden'),
      pressed: document.getElementById('btn-session-select')?.getAttribute('aria-pressed'),
    }));
    check('退出后勾选框没了', state.checks === 0, `还剩 ${state.checks} 个`);
    check('退出后批量条收起来', state.bulkHidden === true, String(state.bulkHidden));
    check('多选开关标记为未按下', state.pressed === 'false', String(state.pressed));
  });

  // --- 2. 一键清理 ------------------------------------------------------------
  await step(page, '清理菜单里有两条清理项', async () => {
    await page.click('#btn-session-filter');
    await settle(page, 400);
    const items = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#session-filter-menu .side-filter-item')).map((el) => ({
        cleanup: el.dataset.cleanup ?? '',
        text: (el.textContent || '').trim(),
      })),
    );
    const cleanups = items.filter((i) => i.cleanup);
    check('清理组里有两条', cleanups.length === 2, JSON.stringify(items));
    const old = cleanups.find((c) => c.cleanup === 'old');
    const all = cleanups.find((c) => c.cleanup === 'all');
    check('「清理旧会话」文案带天数', /30/.test(old?.text ?? ''), old?.text);
    check('「清空全部」文案在', !!all?.text, all?.text);
  });
  await shot(page, '04-cleanup-menu', '筛选菜单：新增的「清理」分组');

  await step(page, '清理 30 天前的会话（保留置顶）', async () => {
    const before = await page.evaluate(() => ({
      rows: document.querySelectorAll('.session-row').length,
      pinned: document.querySelectorAll('.session-row.pinned').length,
    }));
    const dialogsBefore = page.__log.dialogs.length;
    await page.click('#session-filter-menu [data-cleanup="old"]');
    await settle(page, 1000);
    const lastDialog = page.__log.dialogs.slice(dialogsBefore).join(' | ');

    const after = await page.evaluate(() => ({
      rows: document.querySelectorAll('.session-row').length,
      pinned: document.querySelectorAll('.session-row.pinned').length,
      toast: (document.getElementById('live')?.textContent || '').trim(),
    }));
    check('老会话被清掉了', after.rows < before.rows, `清前 ${before.rows} 清后 ${after.rows}`);
    check('置顶的会话留着', after.pinned === before.pinned && before.pinned > 0, JSON.stringify({ before, after }));
    check('界面回报了清理结果', after.toast.length > 0, after.toast);
    check('确认框写清了天数与「置顶保留」', /30/.test(lastDialog) && /置顶/.test(lastDialog), lastDialog);
  });
  await shot(page, '05-after-cleanup-old', '清理 30 天前的会话之后：置顶仍在');

  await step(page, '清空全部会话', async () => {
    const dialogsBefore = page.__log.dialogs.length;
    await page.click('#btn-session-filter');
    await settle(page, 350);
    await page.click('#session-filter-menu [data-cleanup="all"]');
    await settle(page, 1000);
    const lastDialog = page.__log.dialogs.slice(dialogsBefore).join(' | ');

    const after = await page.evaluate(() => ({
      rows: document.querySelectorAll('.session-row').length,
      pinned: document.querySelectorAll('.session-row.pinned').length,
      empty: !!document.querySelector('#session-list .side-empty, #session-list .mascot-empty'),
    }));
    check('全部会话都没了', after.rows === 0, `还剩 ${after.rows} 段`);
    check('置顶的也被清掉了', after.pinned === 0, `还剩 ${after.pinned} 段置顶`);
    check('列表显示空状态', after.empty === true, JSON.stringify(after));
    check('确认框写清了「含置顶」', /置顶/.test(lastDialog), lastDialog);
  });
  await shot(page, '06-after-cleanup-all', '清空全部会话之后：侧栏回到空状态');

  // --- 3. 记忆面板：条数与整理档案 -------------------------------------------
  await step(page, '记忆面板显示条数', async () => {
    await page.click('#tab-settings');
    await settle(page, 800);
    await page.click('#settings-tab-practice');
    await settle(page, 800);

    const state = await page.evaluate(() => ({
      count: (document.getElementId('f-memory-count')?.textContent || '').trim(),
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
  await shot(page, '07-memory-panel', '设置 → 练习分区：记忆面板有条数与「整理档案」');

  await step(page, '整理档案能去重', async () => {
    const before = await page.evaluate(() => ({
      rows: document.querySelectorAll('#f-memories .memory-row').length,
      count: (document.getElementById('f-memory-count')?.textContent || '').trim(),
    }));

    await page.click('#btn-memory-compact');
    await settle(page, 900);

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
  await shot(page, '08-after-compact', '整理档案之后：重复的 AI 记忆被去重');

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

  // --- 4. 窄窗 ----------------------------------------------------------------
  await step(page, '窄窗 720×560 下批量条仍可用', async () => {
    await page.setViewportSize({ width: 720, height: 560 });
    await settle(page, 700);
    await page.click('#tab-practice');
    await settle(page, 600);
    await page.click('#btn-session-select');
    await settle(page, 500);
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
  await shot(page, '09-narrow-720', '窄窗 720×560：批量条仍完整');

  await page.setViewportSize({ width: 1440, height: 900 });
  await settle(page, 400);

  save();
  await browser.close();

  const errs = results.shots.flatMap((s) => s.errors ?? []);
  const consoleErrs = results.shots.flatMap((s) => s.console ?? []).filter((l) => l.includes('[error]'));
  console.log('\n步骤：');
  for (const s of results.steps) console.log(`  ${s.ok ? 'OK  ' : 'FAIL'} ${s.label}${s.ok ? '' : ` → ${s.error}`}`);
  console.log(`\n页面异常 ${errs.length} 条 / 控制台 error ${consoleErrs.length} 条`);
  if (errs.length) console.log(errs.slice(0, 10).join('\n'));
  if (consoleErrs.length) console.log(consoleErrs.slice(0, 10).join('\n'));

  const layoutBad = results.shots.filter((s) => {
    const a = s.anomalies ?? {};
    return (
      (a.overlap?.length ?? 0) + (a.clipped?.length ?? 0) + (a.tinyTarget?.length ?? 0) +
      (a.brokenImg?.length ?? 0) + (a.unnamed?.length ?? 0) > 0
    );
  });
  console.log('\n版面体检：');
  for (const s of layoutBad) {
    const a = s.anomalies;
    console.log(`  ${s.file}: 重叠${a.overlap?.length ?? 0} 裁切${a.clipped?.length ?? 0} 截断${a.truncated?.length ?? 0} 出界${a.offscreen?.length ?? 0} 小目标${a.tinyTarget?.length ?? 0} 无名按钮${a.unnamed?.length ?? 0}`);
    for (const x of (a.overlap ?? []).slice(0, 5)) console.log(`      重叠: ${x}`);
    for (const x of (a.clipped ?? []).slice(0, 5)) console.log(`      裁切: ${x}`);
    for (const x of (a.unnamed ?? []).slice(0, 5)) console.log(`      无名: ${x}`);
  }
  if (!layoutBad.length) console.log('  （无版面问题）');

  if (failures.length) {
    console.error(`\n断言失败 ${failures.length} 条：`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log('\n全部断言通过。');
}

run().catch((e) => {
  console.error('!! 核验中断：', String(e).split('\n').slice(0, 3).join(' | '));
  process.exitCode = 1;
});
