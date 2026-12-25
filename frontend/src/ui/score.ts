/**
 * 分数明细卡：维度分数、改进建议、更好的说法。
 *
 * `compact` 是贴着用户气泡内联的那一版：省掉吉祥物与「几个维度」那句，
 * 卡片更矮——一屏里可能同时挂着好几张卡，太重的卡会把对话流压扁。
 */
import { t } from '../i18n';
import { el } from '../lib/dom';
import { dimensionLabel } from '../lib/labels';
import { mascotImg, scoreMascot } from '../mascots';
import { thresholds, store } from '../state/store';
import type { ScoreReport } from '../types/desktop';
import { setIcon } from '../icons';
import { updateSendState } from './shell';

export function scoreDetails(report: ScoreReport, passed = true, compact = false): HTMLElement {
  const limits = thresholds(store.config);
  const card = el('div', compact ? 'score-card score-card--compact' : 'score-card');
  // 评分只是反馈，不是判卷：不论高低都用同一句引导，别再说「再来一遍」。
  // 分数卡带上陪练者本人，但不再用欢呼 / 批注两种语气施压。
  if (!compact) {
    const art = el('div', 'score-mascot');
    art.innerHTML = mascotImg(scoreMascot(passed));
    card.append(art);
    card.append(el('p', 'score-mascot-line', t('score.feedbackTitle')));
    card.append(
      el(
        'div',
        'score-detail-meta',
        t('score.detailMeta', { n: report.dimensions.length }),
      ),
    );
  }

  const grid = el('div', 'score-grid');
  for (const d of report.dimensions) {
    const cell = el('div', 'dim');
    const top = el('div', 'dim-top');
    const nameWrap = el('span');
    nameWrap.append(el('span', 'dim-name', dimensionLabel(d.name)));
    nameWrap.append(el('span', 'dim-weight', `×${d.weight.toFixed(2)}`));
    top.append(nameWrap);
    const sc = el('span', 'dim-score', String(d.score));
    sc.style.color =
      d.score >= limits.confirm
        ? 'var(--good)'
        : d.score >= limits.confirm - 10
          ? 'var(--warn)'
          : 'var(--bad)';
    top.append(sc);
    cell.append(top);

    const track = el('div', 'dim-track');
    const fill = el('div', 'dim-fill');
    if (d.score < limits.confirm - 10) fill.classList.add('bad');
    else if (d.score < limits.confirm) fill.classList.add('warn');
    fill.style.width = `${Math.max(0, Math.min(100, d.score))}%`;
    track.append(fill);
    cell.append(track);

    if (d.comment) cell.append(el('div', 'dim-comment', d.comment));
    grid.append(cell);
  }
  card.append(grid);

  if (report.comments.length) {
    const notes = el('div', 'score-notes');
    notes.append(el('div', 'score-notes-title', t('score.improve')));
    for (const c of report.comments) notes.append(el('div', 'score-note', c));
    card.append(notes);
  }

  const upgrade = upgradeBlock(report);
  if (upgrade) card.append(upgrade);
  return card;
}

/**
 * 「升级表达」区块：把用户这一句换成更地道的说法。
 *
 * 用户写不出更好的句子时，可以直接照抄——照抄这句就能拿到高分，
 * 所以每个句子都配一个「照抄这句」按钮，点一下就填进输入框。
 */
function upgradeBlock(report: ScoreReport): HTMLElement | null {
  const main = report.upgrade?.trim() ?? '';
  const alts = (report.alternatives ?? []).map((a) => a.trim()).filter(Boolean);
  if (!main && alts.length === 0) return null;

  const block = el('div', 'score-upgrade');
  block.append(el('div', 'score-upgrade-title', t('score.upgradeTitle')));

  if (main) {
    const line = el('div', 'score-upgrade-line');
    line.append(el('span', 'score-upgrade-text', main));
    line.append(useButton(main));
    line.append(copyButton(main));
    block.append(line);
  }

  if (alts.length) {
    block.append(el('div', 'score-upgrade-sub', t('score.alternatives')));
    for (const alt of alts) {
      const line = el('div', 'score-upgrade-line score-upgrade-line--alt');
      line.append(el('span', 'score-upgrade-text', alt));
      line.append(useButton(alt));
      line.append(copyButton(alt));
      block.append(line);
    }
  }
  return block;
}

/** 「照抄这句」：把句子填进输入框，用户直接发送就能拿到高分。 */
function useButton(text: string): HTMLButtonElement {
  const btn = el('button', 'score-upgrade-use', t('score.upgradeUse'));
  btn.type = 'button';
  btn.title = t('score.upgradeUseTitle');
  btn.addEventListener('click', () => {
    const input = document.getElementById('input') as HTMLTextAreaElement | null;
    if (!input) return;
    input.value = text;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
    input.focus();
    updateSendState();
  });
  return btn;
}

function copyButton(text: string): HTMLButtonElement {
  const btn = el('button', 'score-upgrade-copy');
  btn.type = 'button';
  setIcon(btn, 'copy');
  btn.title = t('action.copy');
  btn.setAttribute('aria-label', t('action.copy'));
  btn.addEventListener('click', () => {
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        btn.title = t('score.copied');
        btn.classList.add('done');
        window.setTimeout(() => {
          btn.title = t('action.copy');
          btn.classList.remove('done');
        }, 1600);
      })
      .catch(() => {
        btn.title = t('score.copyFailed');
      });
  });
  return btn;
}
