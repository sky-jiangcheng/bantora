/**
 * 欢迎页的「练习入口区」：情境短任务（P1-1）+ 回访入口（P1-3）。
 *
 * 骨架原则：搭结构、能交互、可验证。任务文案走 i18n；点任务把短任务填进
 * 输入框，用户按一下发送就能开口。回访入口读本地埋点（lastLine / practiceDays），
 * 只在本机、不联网。
 *
 * 不反向依赖 coach.ts：跟现有话题 chip / 三级入口一样，只填输入框 + 聚焦。
 */
import { el, byId } from '../lib/dom';
import { t } from '../i18n';
import { scenariosUpTo, suggestedOpenness, type Scenario } from '../lib/scenarios';
import { revisitLine, snapshot as telemetrySnapshot } from '../lib/telemetry';
import { awardsFrom } from '../lib/awards';
import { thresholds, store } from '../state/store';
import { updateSendState } from './shell';
import { createBrowserAsr } from '../asr/browser';
import { voiceReadiness, type VoiceReady } from '../lib/voice-status';

/** 把文本填进输入框并聚焦、触发发送态刷新。 */
export function fillInput(text: string): void {
  const input = byId<HTMLTextAreaElement>('input');
  input.value = text;
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
  input.focus();
  updateSendState();
}

/** 本周练习次数：从埋点的练习日期里数落在最近 7 天的天数。 */
function practicesThisWeek(): number {
  // 埋点只存日期字符串，这里用 snapshot 的 days 作近似（骨架口径）。
  return telemetrySnapshot().nextDay.days;
}

/**
 * 情境短任务区：按通关次数推断建议开放度，列出该开放度内的场景任务。
 * 每个任务显示场景名 + 开放度徽标，点一下填入 task 文案。
 */
export function scenarioTasks(): HTMLElement {
  const section = el('section', 'entry-section');
  section.append(el('h3', 'entry-title', t('scene.title')));
  section.append(el('p', 'entry-sub', t('scene.hint')));

  const scores = store.progress?.scores ?? [];
  const crowns = awardsFrom(scores, thresholds(store.config).confirm).crowns;
  const openness = suggestedOpenness(crowns);
  const tasks = scenariosUpTo(openness);

  const list = el('div', 'scene-list');
  for (const s of tasks) list.append(scenarioChip(s));
  section.append(list);

  // 说明这一档开放度是怎么来的，且用户可以自己往前走。
  section.append(el('div', 'entry-note', t('scene.levelNote', { level: String(openness) })));
  return section;
}

function scenarioChip(s: Scenario): HTMLElement {
  const chip = el('button', 'scene-chip');
  chip.type = 'button';
  chip.dataset.scene = s.id;
  const name = el('span', 'scene-chip-name', t(s.sceneKey));
  const openness = el('span', 'scene-chip-open', `${'·'.repeat(s.openness)}`);
  openness.title = t('scene.openness', { level: String(s.openness) });
  chip.append(name, openness);
  chip.title = t(s.taskKey);
  chip.addEventListener('click', () => fillInput(t(s.taskKey)));
  return chip;
}

/**
 * 语音就绪卡（P1-2）：把「能不能开口说」与「说不了怎么办」摆到明处。
 * 点卡片不直接开始录音——这里只做状态呈现，真正的入口还是输入区的麦克风键。
 */
const VOICE_NOTE_KEY: Record<VoiceReady, string> = {
  ready: 'voice.ready',
  disabled: 'voice.disabled',
  unsupported: 'voice.unsupported',
  'no-tts': 'voice.noTts',
};

export function voiceCard(): HTMLElement {
  const asr = store.config?.asr;
  const supported = createBrowserAsr().supported();
  const status = voiceReadiness({
    asrEnabled: asr?.enabled !== false,
    asrEngine: asr?.engine ?? 'browser',
    browserSupported: supported,
    ttsEnabled: store.config?.tts?.enabled !== false,
  });

  const card = el('div', `voice-card voice-card--${status}`);
  card.append(el('span', 'voice-card-dot'));
  card.append(el('span', 'voice-card-label', t('voice.label')));
  card.append(el('span', 'voice-card-note', t(VOICE_NOTE_KEY[status])));
  return card;
}

/**
 * 回访横幅：把「上次那句今天再说一次」和「本周练了几次」摆出来。
 * 没有历史时不显示（新用户第一次来不该被回访内容打扰）。
 */
export function revisitBanner(): HTMLElement | null {
  const line = revisitLine();
  const count = practicesThisWeek();
  if (!line && count === 0) return null;

  const banner = el('section', 'revisit-banner');
  if (line) {
    const row = el('div', 'revisit-row');
    row.append(el('span', 'revisit-label', t('revisit.lastLine')));
    const say = el('button', 'revisit-line', line.text);
    say.type = 'button';
    say.title = t('revisit.sayAgain');
    say.addEventListener('click', () => fillInput(line.text));
    row.append(say);
    banner.append(row);
  }
  if (count > 0) {
    banner.append(el('div', 'revisit-count', t('revisit.weekCount', { n: String(count) })));
  }
  return banner;
}
