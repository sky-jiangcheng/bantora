/* v17 补测 A：一键清理（清理 30 天前 / 清空全部）+ 清理后菜单是否收起。
 *
 * 从 check-ui.mjs 里拆出来的独立短脚本：这个机器上的 Chrome 进程
 * 大约 25–30 秒会被系统杀掉，整套断言跑不完，必须分段跑。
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

  await step(page, '清理 30 天前的会话（保留置顶）', async () => {
    const before = await page.evaluate(() => ({
      rows: document.querySelectorAll('.session-row').length,
      pinned: document.querySelectorAll('.session-row.pinned').length,
    }));
    await page.click('#btn-session-filter');
    await settle(page, 400);
    await page.click('#session-filter-menu [data-cleanup="old"]');
    await settle(page, 400);
    // 确认由应用自己画（原生 confirm 在 Tauri 的 WKWebView 里不弹窗）。
    const confirmText = await page.evaluate(() => {
      const mask = document.querySelector('.confirm-mask');
      return {
        title: mask?.querySelector('.confirm-title')?.textContent?.trim() ?? '',
        message: mask?.querySelector('.confirm-message')?.textContent?.trim() ?? '',
      };
    });
    await page.click('.confirm-actions .btn:not(.btn--ghost)');
    await settle(page, 1000);

    const after = await page.evaluate(() => ({
      rows: document.querySelectorAll('.session-row').length,
      pinned: document.querySelectorAll('.session-row.pinned').length,
      toast: (document.getElementById('live')?.textContent || '').trim(),
      menuHidden: document.getElementById('session-filter-menu')?.classList.contains('hidden') ?? false,
      expanded: document.getElementById('btn-session-filter')?.getAttribute('aria-expanded'),
    }));
    check('老会话被清掉了', after.rows < before.rows, `清前 ${before.rows} 清后 ${after.rows}`);
    check('置顶的会话留着', after.pinned === before.pinned && before.pinned > 0, JSON.stringify({ before, after }));
    check('界面回报了清理结果', after.toast.length > 0, after.toast);
    check(
      '确认框写清了天数与「置顶保留」',
      /30/.test(confirmText.message) && /置顶/.test(confirmText.message),
      `${confirmText.title} / ${confirmText.message}`,
    );
    check('清理完菜单自动收起', after.menuHidden === true, JSON.stringify(after));
    check('清理完筛选按钮标记为未展开', after.expanded === 'false', String(after.expanded));
  });
  await shot(page, 'A1-after-cleanup-old', '清理 30 天前的会话之后：置顶仍在、菜单收起');

  await step(page, '清空全部会话', async () => {
    await page.click('#btn-session-filter');
    await settle(page, 400);
    const menuOpen = await page.evaluate(
      () => !document.getElementById('session-filter-menu')?.classList.contains('hidden'),
    );
    check('菜单能重新打开', menuOpen === true, String(menuOpen));
    await page.click('#session-filter-menu [data-cleanup="all"]');
    await settle(page, 400);
    const confirmText = await page.evaluate(
      () => document.querySelector('.confirm-message')?.textContent?.trim() ?? '',
    );
    await page.click('.confirm-actions .btn:not(.btn--ghost)');
    await settle(page, 1000);

    const after = await page.evaluate(() => ({
      rows: document.querySelectorAll('.session-row').length,
      pinned: document.querySelectorAll('.session-row.pinned').length,
      empty: !!document.querySelector('#session-list .side-empty, #session-list .mascot-empty'),
      menuHidden: document.getElementById('session-filter-menu')?.classList.contains('hidden') ?? false,
    }));
    check('全部会话都没了', after.rows === 0, `还剩 ${after.rows} 段`);
    check('置顶的也被清掉了', after.pinned === 0, `还剩 ${after.pinned} 段置顶`);
    check('列表显示空状态', after.empty === true, JSON.stringify(after));
    check('确认框写清了「含置顶」', /置顶/.test(confirmText), confirmText);
    check('清空完菜单自动收起', after.menuHidden === true, JSON.stringify(after));
  });
  await shot(page, 'A2-after-cleanup-all', '清空全部会话之后：侧栏回到空状态');

  save();
  await browser.close();

  console.log('\n步骤：');
  for (const s of results.steps) console.log(`  ${s.ok ? 'OK  ' : 'FAIL'} ${s.label}${s.ok ? '' : ` → ${s.error}`}`);
  if (failures.length) {
    console.error(`\n断言失败 ${failures.length} 条：`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log('\n清理相关断言全部通过。');
}

run().catch((e) => {
  console.error('!! 核验中断：', String(e).split('\n').slice(0, 3).join(' | '));
  process.exitCode = 1;
});
