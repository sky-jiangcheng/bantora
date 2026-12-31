/**
 * 教练对话流：提交、接话、推进轮次。
 *
 * 评分不在这里——它已经是独立的后台批量分析（见 `grading.ts`）。
 * 对话链路只关心「用户说了什么、对方怎么接、下一轮问什么」。
 */
import { api, ApiError } from '../bridge';
import { t } from '../i18n';
import { byId, el } from '../lib/dom';
import { followUpQuestion } from '../lib/feedback';
import { markFirstSentence, markLine } from '../lib/telemetry';
import { stateLabel } from '../lib/labels';
import { isSnapshot, store } from '../state/store';
import type { MachineSnapshot } from '../types/desktop';
import type { RoleId } from '../types/config';
import {
  addMessage,
  announce,
  clearError,
  errorMessage,
  failTranslation,
  fillTranslation,
  fillTyping,
  failUpgrade,
  fillUpgradeForPractice,
  revealResayCard,
  mountTranslation,
  mountUpgrade,
  showError,
  showWelcome,
  system,
  addWritingDraft,
  markWritingAdopted,
  showWritingResult,
  type ErrorAction,
  type WritingCardActions,
} from './messages';
import { openSettings } from './settings';
import { markArticleReviewStale, resetArticleReview } from './article';
import { renderGoal, renderHeader, updateSendState, showChatView } from './shell';
import { backfillScores } from './grading';
import { refreshGradeLine, refreshGradePanel } from './review-panel';
import { backfillMemories } from './memory';
import { showToast } from './toast';
import { ACTIVE_KEY, refreshSessions, renderSessions } from './sessions';
import { renderTimeline } from './timeline';

/** 老师回复（流式）。 */
export async function streamCoachReply(
  prompt: string,
  opts: { pushUser?: boolean } = {},
): Promise<string> {
  const { pushUser = true } = opts;
  if (pushUser) store.chatHistory.push({ role: 'user', content: prompt });
  const target = addMessage('coach', '');
  fillTyping(target, t('coach.thinking'));
  store.streamTarget = target;
  let full = '';
  try {
    full = await api.chat(store.chatHistory, store.mode);
  } catch (e) {
    target.closest('.msg')?.remove();
    throw e;
  } finally {
    store.streamTarget = null;
  }
  const streamed = target.textContent ?? '';
  const text = full || streamed;
  if (!text.trim()) {
    // 模型偶尔一个字都没吐。留着空气泡用户只会以为界面坏了——
    // 移除它，交给调用方的错误卡给出「重试 / 设置」入口。
    target.closest('.msg')?.remove();
    throw new ApiError(t('chat.emptyReply'), 'empty', true);
  }
  target.classList.remove('typing');
  target.replaceChildren();
  target.textContent = text;
  store.chatHistory.push({ role: 'assistant', content: text });
  if (text.trim()) {
    // 先落库再返回，保证下一轮创建前回复已经归属当前轮次。
    await api.recordMessage('assistant', text).catch(() => undefined);
  }
  if (store.autoSpeak && store.config?.tts?.enabled !== false && text.trim()) {
    void api.speak(text).catch(() => undefined);
  }
  if (text.trim()) announce(text);
  return text;
}

/**
 * 翻译模式的一轮：用户写母语 → 气泡下面出译文 → 对方用目标语言接话。
 *
 * 译文与对方回复**合并成一次模型调用**：两者同源同时返回，界面一次填充，
 * 不会再出现「对话内容先出来、译文反而更晚」的卡顿。译文落库用
 * `translation` 角色，恢复会话时挂回同一条用户气泡，且不混进对话上下文
 * （否则对方会把译文再抄一遍）。
 */
export async function runTranslateChat(
  text: string,
  opts: { appendUser?: boolean; translation?: HTMLElement | null } = {},
): Promise<void> {
  if (!store.session || store.busy) return;
  const { appendUser = true } = opts;
  clearError();
  store.busy = true;
  renderHeader();
  updateSendState();

  let block = opts.translation ?? null;
  if (!block && appendUser) {
    const bubble = addMessage('user', text);
    const body = bubble.closest<HTMLElement>('.msg')?.querySelector<HTMLElement>('.msg-body');
    if (body) block = mountTranslation(body);
  }

  // 翻译轮与陪练轮现在共用同一段会话，必须各自独占一个 turn：
  // 先提交开轮、落原话，再放行 + 推进，下一轮才有一个干净的 turn 可落库。
  // 补分时靠这一轮里的 translation 消息跳过打分（见 actor.rs 的判据）。
  let snapshot: MachineSnapshot;
  let reply = '';
  try {
    await api.submit();
    await api.recordMessage('user', text);

    const { translation, reply: coachReply } = await api.translateChat(
      store.chatHistory,
      text,
      'translate',
    );
    reply = coachReply;

    if (block) {
      const translated = translation.trim();
      if (translated) {
        fillTranslation(block, translated);
        // 自动朗读在这一句上是**译文**：用户说的是母语，念原文没有意义。
        if (store.autoSpeak && store.config?.tts?.enabled !== false) {
          void api.speak(translated).catch(() => undefined);
        }
        await api.recordMessage('translation', translated).catch(() => undefined);
      } else {
        failTranslation(block, () => void retryTranslation(block as HTMLElement, text));
      }
    }

    if (reply.trim()) {
      store.chatHistory.push({ role: 'user', content: text });
      store.chatHistory.push({ role: 'assistant', content: reply });
      addMessage('coach', reply);
      await api.recordMessage('assistant', reply).catch(() => undefined);
      if (store.autoSpeak && store.config?.tts?.enabled !== false) {
        void api.speak(reply).catch(() => undefined);
      }
      announce(reply);
    } else {
      throw new ApiError(t('chat.emptyReply'), 'empty', true);
    }

    const released = await api.releaseTurn();
    if (!isSnapshot(released)) throw new ApiError(t('score.badResponse'), 'internal', true);
    snapshot = released;
  } catch (e) {
    try {
      const cancelled = await api.cancelSubmit();
      if (isSnapshot(cancelled)) store.snapshot = cancelled;
    } catch {
      try {
        const current = await api.snapshot();
        if (isSnapshot(current)) store.snapshot = current;
      } catch {
        // 保持原快照，至少让 UI 可继续操作。
      }
    }
    store.busy = false;
    renderHeader();
    updateSendState();
    const isEmptyReply = e instanceof ApiError && e.code === 'empty';
    const actions: ErrorAction[] = [];
    if (isEmptyReply || !(e instanceof ApiError) || e.retryable) {
      actions.push({
        label: t('action.retry'),
        onClick: () => {
          clearError();
          void runTranslateChat(text, { appendUser: false, translation: block });
        },
      });
    }
    actions.push({ label: t('action.openSettings'), onClick: openSettings });
    showError(t('chat.failed'), errorMessage(e), actions);
    return;
  }

  store.snapshot = snapshot;
  renderHeader();
  renderGoal();
  renderTimeline();

  // 接话已贴进对话流，这里只推进轮次（与陪练一致）：翻译轮不打真实分，
  // 后台补分靠 translation 消息跳过它。
  if (snapshot.state === 'turn_complete') {
    try {
      const nextPrompt = followUpQuestion(reply) ?? store.session?.topic ?? '';
      store.snapshot = await api.nextTurn(nextPrompt);
      system(t('next.done'));
      renderHeader();
      renderGoal();
      renderTimeline();
    } catch (e) {
      showError(t('score.finishFailed'), errorMessage(e), [
        { label: t('action.continueNext'), onClick: () => void continueTurn() },
      ]);
    }
  }

  try {
    await refreshSessions();
  } catch (e) {
    system(t('sessions.loadFailed', { msg: errorMessage(e) }));
  }
  store.busy = false;
  renderHeader();
  updateSendState();
}

/**
 * 让用户点「重试翻译」时只重跑译文，不重发对话。
 *
 * 只更新气泡、不落库：翻译轮已经放行并推进到下一个 turn，此时再把译文记到
 * 当前 turn，会让它被误判成翻译轮、连带跳过下一轮的打分。重试只是把这一句
 * 重新显示给用户看，历史里本就没有这条译文，不落库也不算丢。
 */
async function retryTranslation(block: HTMLElement, text: string): Promise<void> {
  try {
    const translated = (await api.translate(text, 'translate')).trim();
    if (!translated) {
      failTranslation(block, () => void retryTranslation(block, text));
      return;
    }
    fillTranslation(block, translated);
  } catch {
    failTranslation(block, () => void retryTranslation(block, text));
  }
}

export async function restartRound(seedText = ''): Promise<void> {
  if (store.busy) return;
  store.busy = true;
  renderHeader();
  try {
    store.snapshot = await api.reset();
    clearError();
    if (seedText) {
      const input = byId<HTMLTextAreaElement>('input');
      input.value = seedText;
      input.focus();
    }
    system(t('restart.done'));
    renderHeader();
    renderGoal();
    renderTimeline();
  } catch (e) {
    showError(t('restart.failed'), errorMessage(e), [
      { label: t('action.openSettings'), onClick: openSettings },
    ]);
  } finally {
    store.busy = false;
    renderHeader();
    updateSendState();
  }
}

export async function continueTurn(): Promise<void> {
  if (store.busy) return;
  store.busy = true;
  renderHeader();
  try {
    store.snapshot = await api.nextTurn(store.session?.topic);
    clearError();
    system(t('next.done'));
    renderHeader();
    renderGoal();
    renderTimeline();
  } catch (e) {
    showError(t('next.failed'), errorMessage(e), [
      { label: t('action.retry'), onClick: () => void continueTurn() },
    ]);
  } finally {
    store.busy = false;
    renderHeader();
    updateSendState();
  }
}

/**
 * 后端返回的状态机快照必须像个快照。
 *
 * IPC 偶尔会带回 null 或结构不对的值（比如后端版本不一致、命令 panic 后返回空）。
 * 这种情况下不能让它炸在下一行的 `scored.last_report` 上——
 * 整个回合会静默卡住，用户只看到界面不动。按失败处理，才有重试按钮可点。
 */

/**
 * 陪练主流程：先把话说完，分数交给后台。
 *
 * 评分已经不是对话的一环了——它是独立的批量分析：扫聊天记录里还没分数的
 * 轮次，按用户原话逐条补算。理由是分数对「这一秒怎么接话」没有任何帮助，
 * 却会让用户盯着「思考中」干等好几秒。
 *
 * 所以这里只有三件事：
 * - 提交并立刻把用户原话落库（批量评分的事实来源）；
 * - 流式接话，出字就显示；
 * - 放行这一轮、推进到下一轮，然后把输入框还给用户。
 *
 * 分数稍后由 `backfillScores` 在后台补齐，不影响这段对话的任何一步。
 */
export async function runScore(
  text: string,
  opts: { appendUser?: boolean } = {},
): Promise<void> {
  if (!store.session || store.busy) return;
  const { appendUser = true } = opts;
  const session = store.session;
  const topic = store.snapshot?.prompt.trim() || session.topic;
  clearError();
  store.busy = true;
  renderHeader();
  updateSendState();
  if (appendUser || !store.lastAnswerRow) {
    const bubble = addMessage('user', text);
    store.lastAnswerRow = bubble.closest<HTMLElement>('.msg');
  }

  let snapshot: MachineSnapshot;
  let reply = '';
  try {
    await api.submit();
    // 用户原话先落库：这一条就是后台评分的输入，不能等打分成功才写。
    await api.recordMessage('user', text);

    // 陪练和助力/翻译走同一条链路：一次 AI 请求同时返回「气泡下的更优建议」
    // 与「对方角色接话」，整段返回，不分两次往返，不拖慢回复速度。
    // 打分完全异步，由 backfillScores 补写，不在这条链路上。
    const bubble = store.lastAnswerRow;
    const body = bubble?.closest<HTMLElement>('.msg')?.querySelector<HTMLElement>('.msg-body');
    let block: HTMLElement | null = null;
    if (body) block = mountUpgrade(body);

    const { upgrade: polished, reply: coachReply } = await api.boostChat(
      store.chatHistory,
      text,
      'coach',
    );
    reply = coachReply;

    if (block) {
      const p = polished.trim();
      if (p) {
        fillUpgradeForPractice(block, p);
        await api.recordMessage('upgrade', p).catch(() => undefined);
      } else {
        failUpgrade(block as HTMLElement, () => {
          clearError();
          void runScore(text, { appendUser: false });
        });
      }
    }

    if (reply.trim()) {
      store.chatHistory.push({ role: 'user', content: text });
      store.chatHistory.push({ role: 'assistant', content: reply });
      addMessage('coach', reply);
      await api.recordMessage('assistant', reply).catch(() => undefined);
      if (store.autoSpeak && store.config?.tts?.enabled !== false) {
        void api.speak(reply).catch(() => undefined);
      }
      announce(reply);
    }

    // 不打分直接放行：分数与「这一轮是否结束」不再绑定。
    const released = await api.releaseTurn();
    if (!isSnapshot(released)) throw new ApiError(t('score.badResponse'), 'internal', true);
    snapshot = released;
  } catch (e) {
    try {
      const cancelled = await api.cancelSubmit();
      if (isSnapshot(cancelled)) store.snapshot = cancelled;
    } catch {
      try {
        const current = await api.snapshot();
        if (isSnapshot(current)) store.snapshot = current;
      } catch {
        // 保持原快照，至少让 UI 可继续操作。
      }
    }
    store.busy = false;
    renderHeader();
    renderGoal();
    updateSendState();
    // 对话流不再等实时评分（分数由后台 grading.ts 异步补写）：教练空回复是「对话失败」，
    // 绝不是「评分失败」。只有后台补分才跟分数打交道，且它静默失败、不打扰用户。
    const isEmptyReply = e instanceof ApiError && e.code === 'empty';
    const actions: ErrorAction[] = [];
    if (isEmptyReply || !(e instanceof ApiError) || e.retryable) {
      actions.push({
        label: t('action.retry'),
        onClick: () => {
          clearError();
          void runScore(text, { appendUser: false });
        },
      });
    }
    actions.push({ label: t('action.restartRound'), onClick: () => void restartRound(text) });
    actions.push({ label: t('action.openSettings'), onClick: openSettings });
    showError(isEmptyReply ? t('chat.failed') : t('score.failed'), errorMessage(e), actions);
    return;
  }

  store.snapshot = snapshot;
  renderHeader();
  renderGoal();
  renderTimeline();
  announce(t('score.announceState', { state: stateLabel(snapshot.state) }));

  // 接话已贴进对话流并加入上下文，这里只推进轮次。
  if (snapshot.state === 'turn_complete') {
    try {
      const nextPrompt = followUpQuestion(reply) ?? session.topic;
      store.snapshot = await api.nextTurn(nextPrompt);
      system(t('next.done'));
      renderHeader();
      renderGoal();
      renderTimeline();
    } catch (e) {
      showError(t('score.finishFailed'), errorMessage(e), [
        { label: t('action.continueNext'), onClick: () => void continueTurn() },
      ]);
    }
  }

  // 小译的中文提示是兜底能力，不能挡住输入框：丢后台跑。
  void api
    .coachHint(topic, text)
    .then(async (hint) => {
      if (hint && hint.trim()) {
        addMessage('hint', hint.trim());
        await api.recordMessage('hint', hint.trim()).catch(() => undefined);
      }
      // 接话、本轮提示、小译提示都会 scrollBottom，把挂在用户气泡下的
      // 反馈卡顶出视口，「重说一遍」按钮跟着消失。等最后一条消息落定，
      // 把反馈卡带回视野，让「最值得改的一点 + 可照说表达 + 重说按钮」可见。
      const cards = byId('messages')?.querySelectorAll<HTMLElement>('.resay-card');
      const lastCard = cards?.[cards.length - 1];
      if (lastCard) revealResayCard(lastCard);
    })
    .catch(() => undefined);

  try {
    await refreshSessions();
  } catch (e) {
    system(t('sessions.loadFailed', { msg: errorMessage(e) }));
  }
  store.busy = false;
  renderHeader();
  updateSendState();

  // 这一轮刚说完：把已有的批改贴回各自那句话下面，等后台算完由 grading 自己补上这一轮的。
  void refreshGradePanel();
  // 对话已经结束，现在才轮到评分与记忆提取。不 await：它们只影响后台数据。
  void backfillScores();
  void backfillMemories();
}

export async function newSession(): Promise<void> {
  if (store.busy) {
    // busy 时静默 return 会让「新对话」像坏了：上一轮还在批改，提前说一声。
    showToast(t('toast.busy'));
    return;
  }
  store.session = null;
  store.snapshot = null;
  store.chatHistory = [];
  store.articleParagraphs = [];
  store.lastAnswerRow = null;
  store.activeScenario = null;
  localStorage.removeItem(ACTIVE_KEY);
  // 在轨迹 / 洞察页点「新对话」也要回到对话视图，欢迎页才看得见。
  showChatView();
  showWelcome();
  renderSessions();
  renderHeader();
  renderGoal();
  renderTimeline();
  updateSendState();
  void refreshGradePanel();
  byId<HTMLTextAreaElement>('input').focus();
}

/**
 * 开一段新会话：建会话 → 取快照 → 让角色先开口 → 落库。
 *
 * 「新建对话」与「换情境」共用这一条路径：两个入口的起始状态必须完全一致，
 * 否则换完情境会长得跟正常开一段对话不一样，用户会以为换坏了。
 *
 * `role` 给了就沿用这个搭子；不给则用配置里当前选的人
 * （后端 `role.or(config.app.role)`）。`scenarioId` 给了就记下当前情境，
 * 情境条据此显示场景名而不是一长串任务正文。
 */
export async function beginCoachSession(
  topic: string,
  role: RoleId | null,
  scenarioId: string | null = null,
): Promise<void> {
  const created = await api.startSession(topic, role, store.mode);
  store.session = created;
  store.lastAnswerRow = null;
  store.activeScenario = scenarioId;
  localStorage.setItem(ACTIVE_KEY, created.id);
  store.snapshot = await api.snapshot();
  // 开场白是角色自己说的话（英文），由后端生成：前端不自己拼措辞，
  // 免得「对方一开口就是中文」，这一轮陪练等于白练。
  const intro = await api.chatOpening(topic).catch(() => '');
  addMessage('user', topic);
  if (intro) {
    addMessage('coach', intro);
    await api.recordMessage('assistant', intro).catch(() => undefined);
  }
  // 给模型的上下文也必须是英文：中文种子会把模型带偏。
  store.chatHistory = [
    { role: 'user', content: `Topic: ${topic}` },
    ...(intro ? [{ role: 'assistant' as const, content: intro }] : []),
  ];
  await refreshSessions();
  renderHeader();
  renderGoal();
}

export async function send(): Promise<void> {
  const input = byId<HTMLTextAreaElement>('input');
  const text = input.value.trim();
  if (!text) return;
  if (store.busy) {
    // Enter 键不经过按钮 disabled 态，busy 时也要有回声。
    showToast(t('toast.busy'));
    return;
  }
  // 首句埋点放在这里而不是 runScore：陪练的第一句走「创建会话」分支，
  // 根本不经过 runScore；翻译、写作同理。send() 是所有模式的唯一入口，
  // 且模块内部保证一次启动只记一条，失败重试也不会重复计数。
  markFirstSentence();
  // 记下最近一句原话，供跨天回访「上次那句今天再说一次」。
  markLine(text);
  input.value = '';
  input.style.height = 'auto';
  updateSendState();

  if (!store.session && store.mode === 'coach' && store.inputLang === 'native') {
    await startTranslateSession(text);
    return;
  }

  if (!store.session && store.mode === 'writing') {
    await startWritingSession(text);
    return;
  }

  if (!store.session) {
    store.busy = true;
    renderHeader();
    try {
      await beginCoachSession(text, null);
      announce(t('chat.started', { topic: text }));
    } catch (e) {
      input.value = text;
      updateSendState();
      showError(t('chat.createFailed'), errorMessage(e), [
        { label: t('action.openSettings'), onClick: openSettings },
      ]);
    } finally {
      store.busy = false;
      renderHeader();
      updateSendState();
    }
    return;
  }

  if (store.mode === 'writing') {
    addWritingDraft(text, writingCardActions());
    return;
  }
  if (store.inputLang === 'native') {
    await runTranslateChat(text);
    return;
  }
  await runScore(text);
}

/**
 * 用母语开口、还没有会话时：先建会话，再跑这一轮翻译。
 *
 * 会话统一以 coach 模式创建——陪练与翻译现在是同一段对话的两种输入语言，
 * 不再各建一段。话题用这句话本身：母语那一句就是内容，侧栏直接显示这句原话。
 */
export async function startTranslateSession(first: string): Promise<void> {
  store.busy = true;
  renderHeader();
  try {
    const created = await api.startSession(first, null, 'coach');
    store.session = created;
    store.lastAnswerRow = null;
    localStorage.setItem(ACTIVE_KEY, created.id);
    store.snapshot = await api.snapshot();
    store.chatHistory = [];
    await refreshSessions();
    renderHeader();
    renderGoal();
  } catch (e) {
    byId<HTMLTextAreaElement>('input').value = first;
    showError(t('chat.createFailed'), errorMessage(e), [
      { label: t('action.openSettings'), onClick: openSettings },
    ]);
    store.busy = false;
    renderHeader();
    updateSendState();
    return;
  }
  store.busy = false;
  await runTranslateChat(first);
}

function writingCardActions(): WritingCardActions {
  return {
    onPolish: (card) => void polishWritingDraft(card),
    onEdit: (card) => {
      const input = byId<HTMLTextAreaElement>('input');
      input.value = card.dataset.draft ?? '';
      card.remove();
      input.focus();
      updateSendState();
    },
    onRemove: (card) => card.remove(),
  };
}

/**
 * 开一段新文章。
 *
 * `topic` 给的是这篇文章的题目（评估的「按这个练」会带推荐话题进来）；
 * 不给就用中性的默认题目。首段草稿可以为空——那时候用户还没写，
 * 情境卡上已经写着题目，输入框等着第一段。
 */
export async function startWritingSession(first: string, topic?: string): Promise<void> {
  store.busy = true;
  renderHeader();
  try {
    const title = topic?.trim() || t('writing.articleTopic');
    const created = await api.startSession(title, null, 'writing');
    store.session = created;
    store.snapshot = await api.snapshot();
    store.chatHistory = [];
    store.articleParagraphs = [];
    resetArticleReview();
    store.lastAnswerRow = null;
    localStorage.setItem(ACTIVE_KEY, created.id);
    await refreshSessions();
    renderHeader();
    renderGoal();
  } catch (e) {
    byId<HTMLTextAreaElement>('input').value = first;
    showError(t('chat.createFailed'), errorMessage(e), [
      { label: t('action.openSettings'), onClick: openSettings },
    ]);
    store.busy = false;
    renderHeader();
    updateSendState();
    return;
  }
  store.busy = false;
  // 新文章不该带着上一段会话的正文：从洞察「按这个练」进来时，
  // 消息区还摆着上一条会话的内容，不清掉会和新题目混在一起。
  if (topic !== undefined) byId('messages').replaceChildren();
  if (first.trim()) addWritingDraft(first, writingCardActions());
  else byId<HTMLTextAreaElement>('input').focus();
  renderHeader();
  updateSendState();
}

async function polishWritingDraft(card: HTMLElement): Promise<void> {
  const draft = card.dataset.draft?.trim() ?? '';
  if (!draft || store.busy || !store.session) return;
  const translate = store.inputLang === 'native';
  const result = card.querySelector<HTMLElement>('.writing-card-result');
  result?.classList.remove('hidden');
  result?.replaceChildren(
    el('div', 'writing-card-text typing', t(translate ? 'writing.translating' : 'writing.polishing')),
  );
  clearError();
  store.busy = true;
  renderHeader();
  try {
    const polished = (
      await api.polishParagraph(
        store.session.topic,
        draft,
        [...store.articleParagraphs],
        translate,
      )
    ).trim();
    if (!polished) throw new Error('Empty polish result');
    showWritingResult(
      card,
      polished,
      () => void adoptWritingParagraph(card, polished),
      () => void polishWritingDraft(card),
    );
  } catch (e) {
    result?.classList.add('hidden');
    showError(t('chat.failed'), errorMessage(e), [
      {
        label: t('action.retry'),
        onClick: () => {
          clearError();
          void polishWritingDraft(card);
        },
      },
      { label: t('action.openSettings'), onClick: openSettings },
    ]);
  } finally {
    store.busy = false;
    renderHeader();
    updateSendState();
  }
}

async function adoptWritingParagraph(card: HTMLElement, polished: string): Promise<void> {
  const draft = card.dataset.draft?.trim() ?? '';
  if (!draft || card.classList.contains('adopted') || store.busy) return;
  clearError();
  store.busy = true;
  renderHeader();
  try {
    await api.recordMessage('user', draft);
    await api.recordMessage('polished', polished);
    store.articleParagraphs.push(polished);
    markWritingAdopted(card, store.articleParagraphs.length, polished);
    // 段数变了：批改栏的「已写 N 段」跟着走，别停在上一段。
    refreshGradeLine();
    // 正文多了一段，之前那篇的分数就不再对应当前这篇文章。
    markArticleReviewStale();
    await refreshSessions();
  } catch (e) {
    showError(t('chat.failed'), errorMessage(e), [
      {
        label: t('action.retry'),
        onClick: () => {
          clearError();
          void adoptWritingParagraph(card, polished);
        },
      },
    ]);
  } finally {
    store.busy = false;
    renderHeader();
    updateSendState();
  }
}
