/* v17 补测 B2：批量删除走应用内确认框，确认之后真的删掉了。
 *
 * 这一条是本轮修的根因：原生 confirm 在 Tauri 的 WKWebView 里不弹窗、
 * 直接返回 false，删除全被吞掉（真机表现就是「点了没反应、也删不掉」）。
 * 这里量的是：确认框由应用自己画、取消不动数据、确认之后列表真的少两段。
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

  // 勾两段
  await page.click('#btn-session-select');
  await settle(page, 250);
  const rows = await page.$$('#session-list .session-row .session-main');
  await rows[0].click();
  await settle(page, 120);
  await rows[1].click();
  await settle(page, 220);

  await step(page, '删除所选：应用内确认框出现，取消不动数据', async () => {
    const before = await page.evaluate(() => document.querySelectorAll('.session-row').length);
    await page.click('#btn-session-delete-selected');
    await settle(page, 350);
    const dlg = await page.evaluate(() => {
      const mask = document.querySelector('.confirm-mask');
      if (!mask) return null;
      const q = (sel) => mask.querySelector(sel)?.textContent?.trim() ?? '';
      return {
        title: q('.confirm-title'),
        message: q('.confirm-message'),
        buttons: Array.from(mask.querySelectorAll('.confirm-actions .btn')).map((b) => b.textContent.trim()),
        danger: !!mask.querySelector('.confirm-actions .btn--danger'),
        role: mask.querySelector('.confirm-panel')?.getAttribute('role'),
        nativeDialogs: 0,
      };
    });
    check('确认框是应用自己画的', dlg !== null, '没有 .confirm-mask');
    check('确认框有标题', (dlg?.title ?? '').length > 0, dlg?.title);
    check('确认框写清了删几段', /\d/.test(dlg?.message ?? ''), dlg?.message);
    check('确认框有两颗按钮', (dlg?.buttons?.length ?? 0) === 2, JSON.stringify(dlg?.buttons));
    check('删除是危险操作（红色按钮）', dlg?.danger === true, String(dlg?.danger));
    check('确认框语义是 dialog', dlg?.role === 'dialog', String(dlg?.role));

    await page.click('.confirm-actions .btn--ghost');
    await settle(page, 250);
    const after = await page.evaluate(() => ({
      rows: document.querySelectorAll('.session-row').length,
      mask: !!document.querySelector('.confirm-mask'),
    }));
    check('取消之后弹窗关掉了', after.mask === false, String(after.mask));
    check('取消之后一段都没删', after.rows === before, `删前 ${before} 删后 ${after.rows}`);
  });
  await shot(page, 'B3-confirm-cancel', '应用内确认框：取消之后列表没动');

  await step(page, '删除所选：确认之后真的删掉了', async () => {
    const before = await page.evaluate(() => document.querySelectorAll('.session-row').length);
    await page.click('#btn-session-delete-selected');
    await settle(page, 300);
    await page.click('.confirm-actions .btn:not(.btn--ghost)');
    await settle(page, 700);
    const after = await page.evaluate(() => ({
      rows: document.querySelectorAll('.session-row').length,
      mask: !!document.querySelector('.confirm-mask'),
      toast: (document.getElementById('live')?.textContent || '').trim(),
      count: document.getElementById('session-bulk-count').textContent.trim(),
      nativeDialogs: 0,
    }));
    check('确认之后弹窗关掉了', after.mask === false, String(after.mask));
    check('列表真的少了两段', after.rows === before - 2, `删前 ${before} 删后 ${after.rows}`);
    check('界面回报了删除结果', after.toast.length > 0, after.toast);
    check('勾选已清空', /0/.test(after.count), after.count);
  });
  await shot(page, 'B4-after-delete', '确认之后：两段会话真的没了');

  await step(page, '整个过程没有原生弹窗', async () => {
    const native = page.__log.dialogs;
    check('没有原生 confirm 弹过', native.length === 0, JSON.stringify(native));
  });

  save();
  await browser.close();

  console.log('\n步骤：');
  for (const s of results.steps) console.log(`  ${s.ok ? 'OK  ' : 'FAIL'} ${s.label}${s.ok ? '' : ` → ${s.error}`}`);
  if (failures.length) {
    console.error(`\n断言失败 ${failures.length} 条：`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log('\n批量删除断言全部通过。');
}

run().catch((e) => {
  console.error('!! 核验中断：', String(e).split('\n').slice(0, 3).join(' | '));
  process.exitCode = 1;
});
