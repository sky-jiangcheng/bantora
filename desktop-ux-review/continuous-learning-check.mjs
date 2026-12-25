import assert from 'node:assert/strict';
import { launch, newPage, goto } from './v13/lib.mjs';
const browser = await launch();
try {
  const page = await newPage(browser);
  await goto(page);
  await page.locator('#btn-new').click();
  const panel = page.locator('[data-learning-panel]:visible').first();
  await panel.getByRole('button', { name: '站会汇报', exact: true }).click();
  await panel.locator('textarea').fill('Yesterday I completed the API.');
  await page.reload();
  await page.locator('#btn-new').click();
  assert.equal(await panel.locator('textarea').inputValue(), 'Yesterday I completed the API.');
  // 模拟另一视图保存了更新版本，旧页面不得覆盖。
  const conflict = await page.evaluate(() => {
    const host = [...document.querySelectorAll('[data-learning-panel]')].find((el) => el.getBoundingClientRect().height && el.getBoundingClientRect().width);
    const submit = [...host.querySelectorAll('button')].find((el) => el.textContent === '提交本步');
    const units = JSON.parse(localStorage.getItem('opensay.learning.v1'));
    units[0].updated += 1;
    localStorage.setItem('opensay.learning.v1', JSON.stringify(units));
    submit.click();
    return host.textContent;
  });
  assert.match(conflict, /状态已在其他视图改变/, 'Old view must report a version conflict');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('opensay.learning.v1'))[0].stage), 'attempt');
  await page.reload();
  await page.locator('#btn-new').click();
  await panel.getByRole('button', { name: '提交本步', exact: true }).click();
  await panel.getByRole('button', { name: '获取参考表达（调用已配置模型）', exact: true }).click();
  await panel.getByRole('button', { name: '隐藏参考，开始重试', exact: true }).click();
  assert.equal(await panel.locator('textarea').inputValue(), '');
  assert.equal(await panel.getByText('原答：', { exact: false }).count(), 0);
  await panel.locator('textarea').fill('The API is ready; testing is next.');
  await panel.getByRole('button', { name: '提交本步', exact: true }).click();
  await panel.getByRole('button', { name: '能独立完成，安排下次', exact: true }).click();
  let units = await page.evaluate(() => JSON.parse(localStorage.getItem('opensay.learning.v1')));
  assert.equal(units[0].stage, 'scheduled');
  assert.equal(units[0].reviews[0].transfer, false);
  // 只推进测试数据的到期时间，不修改系统时钟或伪造成功记录。
  await page.evaluate(() => {
    const units = JSON.parse(localStorage.getItem('opensay.learning.v1'));
    units[0].due = Date.now() - 1;
    localStorage.setItem('opensay.learning.v1', JSON.stringify(units));
  });
  await page.reload();
  await page.locator('#btn-new').click();
  await panel.getByRole('textbox').fill('The API is done and I will test it next.');
  assert.equal(await panel.getByText('模型参考', { exact: false }).count(), 0);
  await panel.getByRole('button', { name: '提交本步', exact: true }).click();
  await panel.getByRole('textbox').fill('The customer report is ready; approval is next.');
  await panel.getByRole('button', { name: '提交本步', exact: true }).click();
  await panel.getByRole('button', { name: '能独立完成，安排下次', exact: true }).click();
  units = await page.evaluate(() => JSON.parse(localStorage.getItem('opensay.learning.v1')));
  assert.equal(units[0].interval, 3);
  assert.equal(units[0].reviews[1].transfer, true);
  const importBackup = async (backup) => {
    const chooser = page.waitForEvent('filechooser');
    await panel.getByRole('button', { name: '导入学习备份', exact: true }).click();
    await (await chooser).setFiles({ name: 'learning.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  };
  await importBackup({ version: 99, units: [] });
  await panel.getByRole('status').filter({ hasText: '备份无效' }).waitFor();
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('opensay.learning.v1')))).length, 1);
  await importBackup({ version: 1, units });
  await panel.getByRole('button', { name: '站会汇报', exact: true }).waitFor();
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: '导出学习记录（包含原文）', exact: true }).click();
  assert.equal((await download).suggestedFilename(), 'opensay-learning.json');
  assert.equal(page.__log.errors.length, 0, page.__log.errors.join('\n'));
  console.log(JSON.stringify({ result: 'passed', journey: 'create → draft restore → feedback → hidden retry → schedule → recall → transfer → reschedule', unitCount: units.length, reviews: units[0].reviews.length, pageErrors: page.__log.errors }, null, 2));
} finally { await browser.close(); }
