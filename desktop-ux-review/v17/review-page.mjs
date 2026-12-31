/* v17 补测 B3：复盘页的新设计。
 *
 * 复盘页原来只有四张统计卡 + 一条平直线图 + 折叠的状态机明细，内容很单薄。
 * 新结构：概览五卡 / 得分轨迹（面积 + 均分线 + 达标线）/ 维度短板 / 逐轮回看，
 * 状态机明细退到最底下默认收起。这里逐块量出来，并检查版面没有裁切与出界。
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

  // 先开一段有历史的会话，复盘页才有内容可看。
  await step(page, '打开一段练过的会话', async () => {
    const rows = await page.$$('#session-list .session-row .session-main');
    await rows[0].click();
    await settle(page, 700);
    const has = await page.evaluate(() => {
      const rows = document.querySelectorAll('#session-list .session-row');
      return rows.length > 0;
    });
    check('会话打开了', has === true, String(has));
  });

  await step(page, '复盘页：四块内容都在', async () => {
    await page.click('#tab-review');
    await settle(page, 900);
    const m = await page.evaluate(() => ({
      stats: document.querySelectorAll('.tl-stats .tl-stat').length,
      notes: Array.from(document.querySelectorAll('.tl-stat-note')).map((n) => n.textContent.trim()),
      cards: document.querySelectorAll('.tl-card').length,
      titles: Array.from(document.querySelectorAll('.tl-card-title')).map((n) => n.textContent.trim()),
      dims: document.querySelectorAll('.tl-dims .tl-dim').length,
      dimNames: Array.from(document.querySelectorAll('.tl-dims .tl-dim-name')).map((n) => n.textContent.trim()),
      rounds: document.querySelectorAll('.tl-round').length,
      quotes: Array.from(document.querySelectorAll('.tl-round-quote')).map((n) => n.textContent.trim()).slice(0, 3),
      better: document.querySelectorAll('.tl-round-better-text').length,
      area: !!document.querySelector('.tl-chart-svg path[fill^="url"]'),
      avgLabel: document.querySelector('.tl-chart-avglabel')?.textContent?.trim() ?? '',
      passLabel: document.querySelector('.tl-chart-label')?.textContent?.trim() ?? '',
      dots: document.querySelectorAll('.tl-chart-dot').length,
      detailHidden: document.querySelector('.tl-detail')?.classList.contains('hidden') ?? null,
      empty: !!document.querySelector('#review-view .mascot-empty'),
    }));
    check('复盘页不是空的', m.empty === false, String(m.empty));
    check('概览卡是五张', m.stats === 5, String(m.stats));
    check('概览卡都带副注', m.notes.length === 5 && m.notes.every((n) => n.length > 0), JSON.stringify(m.notes));
    check('内容卡至少三张', m.cards >= 3, String(m.cards));
    check('维度短板与逐轮回看都在', m.titles.some((t) => /维度/.test(t)) && m.titles.some((t) => /逐轮/.test(t)), JSON.stringify(m.titles));
    check('维度条画出来了', m.dims >= 4, String(m.dims));
    check('维度有名字', m.dimNames.length >= 4 && m.dimNames.every((n) => n.length > 0), JSON.stringify(m.dimNames));
    check('逐轮卡片画出来了', m.rounds >= 1, String(m.rounds));
    check('卡片里有用户原话', m.quotes.some((q) => q.length > 4), JSON.stringify(m.quotes));
    check('更好的说法也摆出来了', m.better >= 1, String(m.better));
    check('折线图有面积填充', m.area === true, String(m.area));
    check('折线图有均分线与达标线', m.avgLabel.length > 0 && m.passLabel.length > 0, `${m.avgLabel} / ${m.passLabel}`);
    check('折线图有数据点', m.dots >= 2, String(m.dots));
    check('状态机明细默认收起', m.detailHidden === true, String(m.detailHidden));
  });
  await shot(page, 'B5-review-page', '复盘页：概览 / 轨迹 / 维度短板 / 逐轮回看');

  await step(page, '逐轮回看那一段长什么样', async () => {
    await page.evaluate(() => {
      const el = document.querySelector('.tl-rounds');
      if (el) el.scrollIntoView({ block: 'start' });
    });
    await settle(page, 400);
    const m = await page.evaluate(() => {
      const card = document.querySelector('.tl-round');
      if (!card) return null;
      const r = card.getBoundingClientRect();
      return {
        h: r.height,
        quote: card.querySelector('.tl-round-quote')?.textContent?.trim() ?? '',
        dims: card.querySelectorAll('.tl-dim').length,
        better: card.querySelector('.tl-round-better-text')?.textContent?.trim() ?? '',
      };
    });
    check('逐轮卡片有内容', m !== null && m.h > 60, JSON.stringify(m));
    check('卡片带原话', (m?.quote ?? '').length > 4, m?.quote);
    check('卡片带维度条', (m?.dims ?? 0) >= 4, String(m?.dims));
    check('卡片带更好的说法', (m?.better ?? '').length > 4, m?.better);
  });
  await shot(page, 'B6-review-rounds', '逐轮回看：每一轮的原话、维度分与更好的说法');

  await step(page, '复盘页没有版面问题', async () => {
    const a = await page.evaluate(() => {
      const out = { truncated: [], tinyTarget: [], offscreen: [], emptyLabel: [] };
      const desc = (el) => {
        let s = el.tagName.toLowerCase();
        if (el.id) s += '#' + el.id;
        const t = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30);
        return s + (t ? ` "${t}"` : '');
      };
      for (const el of document.querySelectorAll('#review-view *')) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        const direct = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
        if (direct && cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) {
          out.truncated.push(`${desc(el)} "${direct.slice(0, 40)}"`);
        }
        if (el.tagName === 'BUTTON' && (r.width < 24 || r.height < 24)) {
          out.tinyTarget.push(`${desc(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
        if (r.right > window.innerWidth + 1) {
          out.offscreen.push(`${desc(el)} right=${Math.round(r.right)}`);
        }
      }
      return out;
    });
    check('复盘页没有截断文本', a.truncated.length === 0, a.truncated.join(' | '));
    check('复盘页没有过小的按钮', a.tinyTarget.length === 0, a.tinyTarget.join(' | '));
    check('复盘页没有出界的元素', a.offscreen.length === 0, a.offscreen.join(' | '));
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
  console.log('\n复盘页断言全部通过。');
}

run().catch((e) => {
  console.error('!! 核验中断：', String(e).split('\n').slice(0, 3).join(' | '));
  process.exitCode = 1;
});
