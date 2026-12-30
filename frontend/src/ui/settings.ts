/**
 * 设置页：分区导航 + 表单。
 *
 * 三条硬规则：
 * 1. **改了什么都能看见**——页面分六个分区，每个分区是若干张卡片，字段有标题、说明与校验提示。
 * 2. **没保存的东西不会丢**——任何改动都会标记「未保存」，关闭时拦截并让用户选择。
 * 3. **不碰过的字段不被改写**——供应商切换按家保留草稿，保存只写用户显式改过的项。
 *
 * 它是**一级视图**，不是盖在应用上的模态卡片：占满主区，没有卡片阴影与外边距。
 */
import { api } from '../bridge';
import { loadLearningUnits } from '../lib/learning-store';
import { getLang, languageName, t } from '../i18n';
import { byId, downloadFile, el } from '../lib/dom';
import { partnerSample } from '../lib/langPreview';
import {
  dimensionLabel,
  providerBaseUrl,
  providerLabel,
  providerNote,
  providerInfos,
} from '../lib/labels';
import { store, thresholds } from '../state/store';
import { USER_AVATARS, userAvatarStyle, type UserAvatarStyle } from '../lib/userAvatar';
import { mascotImg } from '../mascots';
import type {
  AsrEngine,
  Language,
  Persona,
  ProviderId,
  TtsEngine,
} from '../types/config';
import type { MemoryRecord } from '../types/desktop';
import { errorMessage, system } from './messages';
import { refreshLan } from './lan';
import { renderGoal, renderHeader, renderModel, showPracticeView, showSettingsView, setTheme } from './shell';
import { renderMic } from './voice';
import { icon, type IconName } from '../icons';
import { FAMILY_MEMBERS, familyMemberHtml } from '../mascots';
import { growthPanel } from './family';
import { coachLabel, currentRole, rolePicker, roleRelation, setRoleInfos } from './roles';
import { bindRail, rail, selectRail } from './nav';

type SectionId = 'model' | 'practice' | 'voice' | 'appearance' | 'sync' | 'data';

/** 一组表单值：面板状态的全部来源。 */
interface FormValues {
  provider: ProviderId;
  modelId: string;
  apiKey: string;
  baseUrl: string;
  temperature: string;
  chatModelId: string;
  chatTemperature: string;
  persona: Persona;
  language: Language;
  confirmScore: string;
  autoPassScore: string;
  maxAttempts: string;
  ttsEnabled: boolean;
  ttsEngine: TtsEngine;
  asrEnabled: boolean;
  asrEngine: AsrEngine;
  asrLanguage: string;
}

/** 供应商切换时保留的草稿：按家存，切回去原样恢复。 */
interface ProviderDraft {
  baseUrl: string;
  apiKey: string;
  modelId: string;
}

const drafts = new Map<ProviderId, ProviderDraft>();

/** 打开面板时的基线值，用来判断「有没有改动」。 */
let baseline = '';
/** 当前分区。 */
let currentSection: SectionId = 'model';
/** 已拉取的模型列表（按供应商区分）。 */
const modelLists = new Map<ProviderId, string[]>();

// ---------------------------------------------------------------------------
// 结构
// ---------------------------------------------------------------------------

function field(
  titleKey: string,
  titleFallback: string,
  control: string,
  subKey?: string,
  subFallback?: string,
  stacked = false,
): string {
  // 说明跟着控件走，不跟着标签：标签列放长句会折行，把行高和控件基线一起拖乱。
  const sub = subKey
    ? `<span class="field-sub" data-i18n="${subKey}">${subFallback ?? ''}</span>`
    : '';
  return `<div class="field-row${stacked ? ' field-row--stacked' : ''}">
      <div class="field-label">
        <span class="field-title" data-i18n="${titleKey}">${titleFallback}</span>
      </div>
      <div class="field-control">${control}${sub}</div>
    </div>`;
}

function stepper(id: string, min: string, max: string, step: string, placeholder = ''): string {
  return `<div class="stepper">
        <button class="stepper-btn" type="button" data-stepper="${id}" data-delta="-1" tabindex="-1" aria-label="-">−</button>
        <input class="input input--num" id="${id}" type="number" min="${min}" max="${max}" step="${step}" placeholder="${placeholder}" />
        <button class="stepper-btn" type="button" data-stepper="${id}" data-delta="1" tabindex="-1" aria-label="+">+</button>
      </div>`;
}

function segmented(
  id: string,
  options: Array<{ value: string; label: string; i18n?: string }>,
): string {
  const items = options
    .map(
      (o) =>
        `<button class="segmented-item" type="button" role="radio" aria-checked="false" data-value="${o.value}"${
          o.i18n ? ` data-i18n="${o.i18n}"` : ''
        }>${o.label}</button>`,
    )
    .join('');
  return `<div class="segmented" id="${id}" role="radiogroup">${items}</div>`;
}

/** 可选的目标语言：代码 + 该语言的自称，选项文案按当前界面语言生成。 */
const TARGET_LANGUAGES: Array<[string, string]> = [
  ['en', 'English'],
  ['en-US', 'English (US)'],
  ['en-GB', 'English (UK)'],
  ['ja', '日本語'],
  ['de', 'Deutsch'],
  ['es', 'Español'],
];

/**
 * 目标语言下拉的选项文案。
 *
 * 以前写死「英语 English」，德语界面下还是中文——选项是和界面语言同一层的东西，
 * 得跟字典一起变；只有在自称与译名不同时才补上自称，方便按母语找。
 */
function optionLabel(code: string, endonym: string): string {
  const localized = languageName(code);
  return localized.toLowerCase() === endonym.toLowerCase()
    ? localized
    : `${localized} ${endonym}`;
}

export function refreshLangPreviewInSettings(): void {
  const lang = byId<HTMLSelectElement>('f-language').value;
  byId('lang-preview-partner-label').textContent = t('settings.langPreviewPartnerLabel', {
    role: coachLabel(), lang: languageName(lang),
  });
  byId('lang-preview-partner-text').textContent = partnerSample(lang);
}

function settingsMarkup(): string {
  return `
    <div class="settings-page" id="settings-page">
      <header class="settings-head">
        <div class="settings-head-text">
          <h2 class="settings-title" id="settings-title" data-i18n="settings.title">设置</h2>
          <span class="settings-sub" data-i18n="settings.subtitle">模型连接、练习策略与界面偏好</span>
        </div>
        <button class="icon-btn" id="btn-close-settings" type="button" data-i18n-aria-label="settings.close">${icon('close')}</button>
      </header>

      <div class="settings-split">
        <nav class="rail rail--vertical" id="settings-rail" role="tablist" data-i18n-aria-label="settings.sections"></nav>

        <div class="settings-content" id="settings-content">
          <div class="form-error hidden" id="f-error" role="alert"></div>

          <!-- 模型连接 -->
          <section class="settings-section" id="settings-section-model" data-section="model">
            <div class="page-head">
              <h3 class="page-title" data-i18n="settings.modelTitle">模型连接</h3>
              <p class="page-desc" data-i18n="settings.modelDesc">填好端点与密钥，就能开始打分。</p>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h4 class="card-title" data-i18n="settings.cardScore">打分模型</h4>
                  <p class="card-desc" data-i18n="settings.cardScoreDesc">每次提交后由它给出四个维度的分数与评语。</p>
                </div>
              </div>
              <div class="card-body">
                ${field(
                  'settings.provider',
                  '供应商',
                  `<select class="select" id="f-provider"></select>
                   <span class="field-hint" id="f-provider-note"></span>`,
                )}
                ${field(
                  'settings.baseUrl',
                  '服务地址',
                  `<input class="input input--mono" id="f-url" spellcheck="false" autocomplete="off" placeholder="https://api.deepseek.com/v1" />
                   <span class="field-error hidden" id="f-url-error"></span>`,
                  'settings.baseUrlDesc',
                  'OpenAI 兼容接口的根地址。',
                )}
                ${field(
                  'settings.apiKey',
                  'API Key',
                  `<input class="input input--mono" id="f-key" type="password" spellcheck="false" autocomplete="off" placeholder="sk-…" />
                   <span class="field-hint" id="f-key-hint"></span>`,
                  'settings.apiKeyDesc',
                  '加密保存在本机；留空表示保持原值不变。',
                )}
                ${field(
                  'settings.scoreModel',
                  '打分模型',
                  `<div class="field-control-row">
                     <input class="input input--mono" id="f-model" spellcheck="false" autocomplete="off" placeholder="deepseek-chat" />
                     <button class="btn btn--ghost btn--sm" type="button" id="btn-fetch-models" data-i18n="settings.fetchModels">获取模型列表</button>
                   </div>
                   <div class="chip-row hidden" id="f-model-chips"></div>
                   <span class="field-hint" id="f-model-hint"></span>
                   <span class="field-error hidden" id="f-model-error"></span>`,
                  'settings.scoreModelDesc',
                  '可以下拉选，也可以直接填模型 ID。',
                )}
                ${field(
                  'settings.temperature',
                  '采样温度',
                  stepper('f-temp', '0', '2', '0.1', '0.3'),
                  'settings.temperatureDesc',
                  '越低越稳定，打分建议 0.2–0.4。',
                )}
              </div>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h4 class="card-title" data-i18n="settings.cardChat">对话模型</h4>
                  <p class="card-desc" data-i18n="settings.cardChatDesc">自由对话用的模型；留空则与打分模型一致。</p>
                </div>
                <span class="badge badge--live" data-i18n="settings.optional">可选</span>
              </div>
              <div class="card-body">
                ${field(
                  'settings.chatModel',
                  '对话模型 ID',
                  `<input class="input input--mono" id="f-chat-model" spellcheck="false" autocomplete="off" placeholder="gpt-4o-mini" />`,
                )}
                ${field(
                  'settings.chatTemp',
                  '对话温度',
                  stepper('f-chat-temp', '0', '2', '0.1', '0.3'),
                  'settings.chatTempDesc',
                  '留空则跟随打分模型的温度。',
                )}
              </div>
            </div>
          </section>

          <!-- 练习 -->
          <section class="settings-section hidden" id="settings-section-practice" data-section="practice">
            <div class="page-head">
              <h3 class="page-title" data-i18n="settings.practiceTitle">练习策略</h3>
              <p class="page-desc" data-i18n="settings.practiceDesc">决定老师什么时候放行、每轮允许你提交几次。</p>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h4 class="card-title" data-i18n="settings.cardThreshold">老师与达标线</h4>
                  <p class="card-desc" data-i18n="settings.cardThresholdDesc">阈值写入共享配置，CLI 立即生效。</p>
                </div>
              </div>
              <div class="card-body">
                ${field(
                  'settings.targetLanguage',
                  '目标语言',
                  `<select class="select" id="f-language">
${TARGET_LANGUAGES.map(([code, endonym]) => `                     <option value="${code}">${optionLabel(code, endonym)}</option>`).join('\n')}
                   </select>`,
                  'settings.targetLanguageDesc',
                  '角色对话、打分口径、朗读与识别都跟着换。',
                )}
                ${field(
                  'settings.persona',
                  '老师风格',
                  segmented('f-persona', [
                    { value: 'encouraging', label: '鼓励型', i18n: 'persona.encouraging' },
                    { value: 'strict', label: '严谨型', i18n: 'persona.strict' },
                  ]),
                  'settings.personaDesc',
                  '影响评语的严厉程度。',
                )}
                ${field(
                  'settings.confirmLine',
                  '达标线',
                  stepper('f-confirm', '0', '100', '1'),
                  'settings.confirmLineDesc',
                  '达到该分数即通过本轮。',
                )}
                ${field(
                  'settings.autoLine',
                  '自动放行线',
                  stepper('f-auto', '0', '100', '1'),
                  'settings.autoLineDesc',
                  '达到该分数直接放行，不再要求你重答。',
                )}
                ${field(
                  'settings.maxAttempts',
                  '每轮最多提交次数',
                  stepper('f-max', '1', '10', '1'),
                  'settings.maxAttemptsDesc',
                  '超过次数后本轮结束。',
                )}
              </div>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h4 class="card-title" data-i18n="settings.cardRubric">评分维度</h4>
                  <p class="card-desc" data-i18n="settings.cardRubricDesc">每次打分都会按这四个维度给分与写评语。</p>
                </div>
              </div>
              <div class="card-body">
                <div class="rubric-list" id="f-rubric"></div>
              </div>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h4 class="card-title" data-i18n="settings.cardMemory">AI 记住的关于你</h4>
                  <p class="card-desc" data-i18n="settings.cardMemoryDesc">陪练把对话里有长期价值的事记在这里，接话更懂你；打分不受影响。</p>
                </div>
                <div class="field-control">
                  <label class="switch">
                    <input type="checkbox" id="f-memory-enabled" />
                    <span class="switch-track"><span class="switch-thumb"></span></span>
                  </label>
                </div>
              </div>
              <div class="card-body">
                <div class="memory-head">
                  <span class="memory-count" id="f-memory-count"></span>
                  <button type="button" class="btn btn--ghost btn--sm" id="btn-memory-compact" data-i18n="memory.compact">整理档案</button>
                </div>
                <div class="memory-list" id="f-memories"></div>
                <div class="memory-add">
                  <!-- 分类先行：写「我喜欢聊咖啡」默认进其他（fact）就成了无主事实，
                       推荐与接话都吃不到分类的红利；先选类再写内容。 -->
                  <select class="input select memory-kind-select" id="f-memory-kind">
                    <option value="interest" data-i18n="memory.kind.interest">兴趣</option>
                    <option value="preference" data-i18n="memory.kind.preference">偏好</option>
                    <option value="goal" data-i18n="memory.kind.goal">目标</option>
                    <option value="habit" data-i18n="memory.kind.habit">习惯</option>
                    <option value="weakness" data-i18n="memory.kind.weakness">弱点</option>
                    <option value="fact" data-i18n="memory.kind.fact">其他</option>
                  </select>
                  <input type="text" class="input" id="f-memory-input" data-i18n-placeholder="settings.memoryAddPlaceholder" />
                  <button type="button" class="btn btn--ghost" id="btn-memory-add" data-i18n="settings.memoryAdd">添加</button>
                </div>
                <p class="note" data-i18n="settings.memoryPrivacy">只存本机；提取走你自己配置的模型，随时可关。</p>
              </div>
            </div>
          </section>

          <!-- 语音 -->
          <section class="settings-section hidden" id="settings-section-voice" data-section="voice">
            <div class="page-head">
              <h3 class="page-title" data-i18n="settings.voiceTitle">语音</h3>
              <p class="page-desc" data-i18n="settings.voiceDesc">朗读与识别；关闭后对应入口会在界面上隐藏。</p>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h4 class="card-title" data-i18n="settings.cardTts">朗读</h4>
                  <p class="card-desc" data-i18n="settings.cardTtsDesc">让老师的回复念出来。</p>
                </div>
              </div>
              <div class="card-body">
                <div class="field-row">
                  <div class="field-label">
                    <span class="field-title" data-i18n="settings.ttsEnabled">启用朗读</span>
                    <span class="field-sub" data-i18n="settings.ttsEnabledText">在回复下方显示朗读按钮</span>
                  </div>
                  <div class="field-control">
                    <label class="switch">
                      <input type="checkbox" id="f-tts-enabled" />
                      <span class="switch-track"><span class="switch-thumb"></span></span>
                    </label>
                  </div>
                </div>
                ${field(
                  'settings.ttsEngine',
                  '朗读引擎',
                  `<select class="select" id="f-tts-engine">
                     <option value="browser" data-i18n="settings.ttsBrowser">浏览器 / 系统语音</option>
                     <option value="edge" data-i18n="settings.ttsEdge">Edge 朗读</option>
                     <option value="openai" data-i18n="settings.ttsOpenai">OpenAI TTS</option>
                     <option value="azure" data-i18n="settings.ttsAzure">Azure TTS</option>
                   </select>`,
                )}
              </div>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h4 class="card-title" data-i18n="settings.cardAsr">语音输入</h4>
                  <p class="card-desc" data-i18n="settings.cardAsrDesc">按住麦克风说话，识别结果直接填进输入框。</p>
                </div>
              </div>
              <div class="card-body">
                <div class="field-row">
                  <div class="field-label">
                    <span class="field-title" data-i18n="settings.asrEnabled">启用语音输入</span>
                    <span class="field-sub" data-i18n="settings.asrEnabledText">在输入框旁显示麦克风按钮</span>
                  </div>
                  <div class="field-control">
                    <label class="switch">
                      <input type="checkbox" id="f-asr-enabled" />
                      <span class="switch-track"><span class="switch-thumb"></span></span>
                    </label>
                  </div>
                </div>
                ${field(
                  'settings.asrEngine',
                  '识别引擎',
                  `<select class="select" id="f-asr-engine">
                     <option value="browser" data-i18n="settings.asrBrowser">浏览器识别</option>
                     <option value="http" data-i18n="settings.asrHttp">HTTP 端点</option>
                     <option value="edge" data-i18n="settings.asrEdge">Edge 识别</option>
                     <option value="custom" data-i18n="settings.asrCustom">自定义</option>
                   </select>`,
                )}
                ${field(
                  'settings.asrLanguage',
                  '识别语言',
                  `<select class="select" id="f-asr-lang">
                     <option value="" data-i18n="settings.asrFollow">跟随应用</option>
                     <option value="en-US">en-US</option>
                     <option value="en-GB">en-GB</option>
                     <option value="en">en</option>
                   </select>`,
                )}
              </div>
            </div>
          </section>

          <!-- 外观 -->
          <section class="settings-section hidden" id="settings-section-appearance" data-section="appearance">
            <div class="page-head">
              <h3 class="page-title" data-i18n="settings.appearanceTitle">外观</h3>
              <p class="page-desc" data-i18n="settings.appearanceDesc">只影响本机界面，不写入共享配置。</p>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h4 class="card-title" data-i18n="settings.cardTheme">主题与语言</h4>
                  <p class="card-desc" data-i18n="settings.cardThemeDesc">切换立即生效，不需要保存。</p>
                </div>
                <span class="badge badge--accent" data-i18n="settings.instant">即时生效</span>
              </div>
              <div class="card-body">
                ${field(
                  'settings.theme',
                  '主题',
                  segmented('f-theme', [
                    { value: 'system', label: '跟随系统', i18n: 'theme.system' },
                    { value: 'light', label: '浅色', i18n: 'theme.light' },
                    { value: 'dark', label: '深色', i18n: 'theme.dark' },
                  ]),
                  undefined,
                  undefined,
                  true,
                )}
                ${field(
                  'settings.uiLang',
                  '界面语言',
                  segmented('f-ui-lang', [
                    { value: 'zh', label: '中文' },
                    { value: 'en', label: 'English' },
                    { value: 'ja', label: '日本語' },
                    { value: 'de', label: 'Deutsch' },
                    { value: 'es', label: 'Español' },
                  ]),
                  undefined,
                  undefined,
                  true,
                )}
                <div class="lang-preview" aria-live="polite">
                  <strong data-i18n="settings.langPreviewTitle">切换后你会看到</strong>
                  <div><span data-i18n="settings.langPreviewYiLabel">小译 · 界面语言</span><p data-i18n="settings.langPreviewYiText">这句可以说得更地道一点。</p></div>
                  <div><span data-i18n="settings.langPreviewCoachLabel">点评 · 界面语言</span><p data-i18n="settings.langPreviewCoachText">语法没问题。</p></div>
                  <div><span id="lang-preview-partner-label"></span><p id="lang-preview-partner-text"></p></div>
                  <p class="note note--tight" data-i18n="settings.langPreviewNote">对方始终用目标语言回你。</p>
                </div>
              </div>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h4 class="card-title" data-i18n="settings.cardRole">对话角色</h4>
                  <p class="card-desc" data-i18n="settings.cardRoleDesc">换个人陪你练：语气、话题、开场都会跟着换。</p>
                </div>
                <span class="badge badge--accent" data-i18n="settings.instant">即时生效</span>
              </div>
              <div class="card-body">
                <div id="settings-role-picker"></div>
                <div class="sr-only" id="settings-role-note"></div>
              </div>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h4 class="card-title" data-i18n="settings.cardAvatar">我的形象</h4>
                  <p class="card-desc" data-i18n="settings.cardAvatarDesc">化身会出现在对话气泡和个人信息区，随时可换。</p>
                </div>
              </div>
              <div class="card-body">
                <div class="avatar-strip" id="settings-avatar"></div>
              </div>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h4 class="card-title" data-i18n="settings.cardProfile">我的成长</h4>
                  <p class="card-desc" data-i18n="settings.cardProfileDesc">等级看累计总分，通关次数解锁新角色。</p>
                </div>
              </div>
              <div class="card-body" id="settings-profile"></div>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h4 class="card-title" data-i18n="family.settings.title">茶水间同事</h4>
                  <p class="card-desc" data-i18n="family.settings.note">界面里的每个角色都有分工，认脸比记图标快。</p>
                </div>
              </div>
              <div class="card-body">
                <div class="family-strip">${FAMILY_MEMBERS.map(familyMemberHtml).join('')}</div>
              </div>
            </div>
          </section>

          <!-- 同步 -->
          <section class="settings-section hidden" id="settings-section-sync" data-section="sync">
            <div class="page-head">
              <h3 class="page-title" data-i18n="settings.syncTitle">局域网同步</h3>
              <p class="page-desc" data-i18n="settings.syncDesc">让手机上的客户端读取本机配置，默认关闭。</p>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h4 class="card-title" data-i18n="settings.cardLan">同步服务</h4>
                  <p class="card-desc" data-i18n="settings.cardLanDesc">只返回剔除密钥后的配置，不提供写入能力。</p>
                </div>
                <span class="badge badge--live" data-i18n="settings.readonly">只读</span>
              </div>
              <div class="card-body">
                <div class="lan-box" id="lan-box">
                  <div class="lan-head">
                    <span id="lan-status" data-i18n="lan.off">未开启</span>
                    <span class="lan-state" id="lan-state">OFF</span>
                  </div>
                  <div class="lan-detail hidden" id="lan-detail">
                    <div class="lan-row"><span class="lan-label" data-i18n="lan.address">地址</span><code id="lan-url"></code></div>
                    <div class="lan-row"><span class="lan-label" data-i18n="lan.code">配对码</span><code id="lan-code"></code></div>
                  </div>
                  <div class="lan-actions">
                    <button class="btn btn--secondary btn--sm" id="btn-lan-start" type="button" data-i18n="lan.start">开启</button>
                    <button class="btn btn--secondary btn--sm" id="btn-lan-stop" type="button" data-i18n="lan.stop">关闭</button>
                    <button class="btn btn--ghost btn--sm" id="btn-lan-copy" type="button" data-i18n="lan.copy">复制地址</button>
                  </div>
                  <div class="note note--tight" id="lan-note" data-i18n="lan.note">iOS 端需同时填写地址与配对码；只返回剔除密钥后的配置。</div>
                </div>
              </div>
            </div>
          </section>
          <!-- 数据 -->
          <section class="settings-section hidden" id="settings-section-data" data-section="data">
            <div class="page-head">
              <h3 class="page-title" data-i18n="settings.dataTitle">数据管理</h3>
              <p class="page-desc" data-i18n="settings.dataDesc">导出本机练习记录，便于迁移或留档。</p>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h4 class="card-title" data-i18n="settings.cardBackup">备份全部会话</h4>
                  <p class="card-desc" data-i18n="settings.cardBackupDesc">把本机所有会话导出成单个 JSON 文件，只读本机 SQLite，不涉及云端。</p>
                </div>
              </div>
              <div class="card-body">
                <div class="settings-actions">
                  <button class="btn btn--secondary" id="btn-backup" type="button" data-i18n="settings.backupNow">导出 JSON 文件</button>
                  <span class="note note--tight" id="settings-backup-note"></span>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      <div class="unsaved-bar hidden" id="settings-unsaved">
        <span data-i18n="settings.unsavedHint">有未保存的修改，关闭将丢失。</span>
        <div class="unsaved-bar-actions">
          <button class="btn btn--sm btn--ghost" id="btn-discard-settings" data-i18n="settings.discard">丢弃并关闭</button>
          <button class="btn btn--sm btn--primary" id="btn-continue-settings" data-i18n="settings.keepEditing">继续编辑</button>
        </div>
      </div>

      <footer class="settings-foot">
        <span class="badge badge--warn hidden" id="settings-dirty" data-i18n="settings.dirty">未保存</span>
        <span class="note" id="settings-foot-note" data-i18n="settings.footNote">配置与 CLI 共用同一份文件</span>
        <div class="settings-foot-actions">
          <button class="btn btn--ghost" id="btn-cancel-settings" data-i18n="settings.cancel">取消</button>
          <button class="btn btn--primary" id="btn-save-settings" data-i18n="settings.save">保存设置</button>
        </div>
      </footer>
    </div>`;
}

/** 设置页内轨的六个分区：与顶栏一级导航、成长页子页同一套 rail 组件。 */
const SECTION_DEFS: Array<{
  id: SectionId;
  labelKey: string;
  icon: IconName;
}> = [
  { id: 'model', labelKey: 'settings.sectionModel', icon: 'plug' },
  { id: 'practice', labelKey: 'settings.sectionPractice', icon: 'target' },
  { id: 'voice', labelKey: 'settings.sectionVoice', icon: 'volume' },
  { id: 'appearance', labelKey: 'settings.sectionAppearance', icon: 'sun' },
  { id: 'sync', labelKey: 'settings.sectionSync', icon: 'link' },
  { id: 'data', labelKey: 'settings.sectionData', icon: 'book' },
];

// ---------------------------------------------------------------------------
// 取值
// ---------------------------------------------------------------------------

function num(id: string): string {
  return byId<HTMLInputElement>(id).value.trim();
}

function readValues(): FormValues {
  return {
    provider: byId<HTMLSelectElement>('f-provider').value as ProviderId,
    modelId: num('f-model'),
    apiKey: byId<HTMLInputElement>('f-key').value,
    baseUrl: num('f-url'),
    temperature: num('f-temp'),
    chatModelId: num('f-chat-model'),
    chatTemperature: num('f-chat-temp'),
    persona: activeValue('f-persona') as Persona,
    language: byId<HTMLSelectElement>('f-language').value as Language,
    confirmScore: num('f-confirm'),
    autoPassScore: num('f-auto'),
    maxAttempts: num('f-max'),
    ttsEnabled: byId<HTMLInputElement>('f-tts-enabled').checked,
    ttsEngine: byId<HTMLSelectElement>('f-tts-engine').value as TtsEngine,
    asrEnabled: byId<HTMLInputElement>('f-asr-enabled').checked,
    asrEngine: byId<HTMLSelectElement>('f-asr-engine').value as AsrEngine,
    asrLanguage: byId<HTMLSelectElement>('f-asr-lang').value,
  };
}

function activeValue(groupId: string): string {
  const active = byId(groupId).querySelector<HTMLElement>('.segmented-item.active');
  return active?.dataset.value ?? '';
}

function setActive(groupId: string, value: string): void {
  for (const item of byId(groupId).querySelectorAll<HTMLElement>('.segmented-item')) {
    const on = item.dataset.value === value;
    item.classList.toggle('active', on);
    item.setAttribute('aria-checked', String(on));
  }
}

function fingerprint(values: FormValues): string {
  return JSON.stringify(values);
}

// ---------------------------------------------------------------------------
// 渲染
// ---------------------------------------------------------------------------

function renderProviderOptions(selected: ProviderId): void {
  const select = byId<HTMLSelectElement>('f-provider');
  select.replaceChildren();
  for (const p of providerInfos()) {
    const opt = el('option', undefined, providerLabel(p.id));
    opt.value = p.id;
    select.append(opt);
  }
  select.value = selected;
}

/** 供应商相关的提示文案随选择变化。 */
function renderProviderHints(): void {
  const provider = byId<HTMLSelectElement>('f-provider').value;
  const info = providerInfos().find((p) => p.id === provider);
  byId('f-provider-note').textContent = providerNote(provider);

  const url = byId<HTMLInputElement>('f-url');
  const urlField = url.closest<HTMLElement>('.field-row');
  const needsUrl = !info?.base_url;
  urlField?.classList.toggle('is-required', needsUrl);
  url.placeholder = info?.base_url || 'https://api.example.com/v1';

  const key = byId<HTMLInputElement>('f-key');
  const needsKey = info?.api_key_required ?? false;
  // 「该供应商需要 API Key。」只是把上一行的字段名再说一遍——
  // 必填时留空，下面那条「加密保存在本机；留空表示保持原值不变」已经说清了；
  // 只有「无需鉴权」这种反常识的情况才值得多一行提示。
  const keyHint = byId('f-key-hint');
  keyHint.classList.toggle('hidden', needsKey);
  keyHint.textContent = needsKey ? '' : t('settings.apiKeyOptional');
  key.placeholder = needsKey ? 'sk-…' : t('settings.noKey');
  // 不需要 Key 的时候，「加密保存在本机；留空表示保持原值不变」也无从谈起——
  // 那行只对「要填一串密钥、填了会加密存下来」的场景有意义。
  document
    .querySelector<HTMLElement>('.field-sub[data-i18n="settings.apiKeyDesc"]')
    ?.classList.toggle('hidden', !needsKey);
}

/** 已拉取的模型列表渲染成一排可点的标签。 */
function renderModelChips(provider: ProviderId): void {
  const box = byId('f-model-chips');
  const models = modelLists.get(provider) ?? [];
  box.replaceChildren();
  box.classList.toggle('hidden', models.length === 0);
  for (const id of models) {
    const chip = el('button', 'chip', id);
    chip.type = 'button';
    chip.addEventListener('click', () => {
      byId<HTMLInputElement>('f-model').value = id;
      byId<HTMLInputElement>('f-model').dispatchEvent(new Event('input', { bubbles: true }));
    });
    box.append(chip);
  }
  byId('f-model-hint').textContent = models.length
    ? t('settings.modelsFound', { count: String(models.length) })
    : '';
}

/** 评分维度一览：只读展示，说明阈值作用在什么上。 */
function renderRubric(): void {
  const box = byId('f-rubric');
  box.replaceChildren();
  const dims = store.config?.correction?.rubric?.dimensions ?? [];
  if (dims.length === 0) {
    box.append(el('div', 'note', t('settings.noRubric')));
    return;
  }
  for (const dim of dims) {
    const row = el('div', 'rubric-row');
    const head = el('div', 'rubric-head');
    head.append(el('span', 'rubric-name', dimensionLabel(dim.name)));
    head.append(el('span', 'rubric-weight', `${Math.round(dim.weight * 100)}%`));
    const track = el('div', 'rubric-track');
    const fill = el('div', 'rubric-fill');
    fill.style.width = `${Math.round(dim.weight * 100)}%`;
    track.append(fill);
    row.append(head, track);
    box.append(row);
  }
}

// ---------------------------------------------------------------------------
// 交互
// ---------------------------------------------------------------------------

function setFieldError(id: string, message: string): void {
  const node = byId(id);
  node.textContent = message;
  node.classList.toggle('hidden', !message);
  node.closest<HTMLElement>('.field-row')?.classList.toggle('is-invalid', !!message);
}

function clearErrors(): void {
  byId('f-error').classList.add('hidden');
  byId('f-error').textContent = '';
  for (const id of ['f-url-error', 'f-model-error']) {
    setFieldError(id, '');
  }
}

function showSummary(message: string): void {
  const box = byId('f-error');
  box.textContent = message;
  box.classList.remove('hidden');
}

// ----- AI 记住的关于你（用户档案记忆） -----

/** 记忆分类的展示名：与 core 的 KINDS 对齐，未知分类按 fact 处理。 */
const MEMORY_KIND_KEYS: Record<string, string> = {
  goal: 'memory.kind.goal',
  habit: 'memory.kind.habit',
  interest: 'memory.kind.interest',
  preference: 'memory.kind.preference',
  weakness: 'memory.kind.weakness',
  fact: 'memory.kind.fact',
};

function memoryKindLabel(kind: string): string {
  return t(MEMORY_KIND_KEYS[kind] ?? 'memory.kind.fact');
}

/** 一条记忆的行：分类标签 + 来源徽标 + 内容 + 编辑/删除。 */
function memoryRow(m: MemoryRecord): HTMLElement {
  const row = el('div', 'memory-row');
  row.dataset.id = m.id;

  const tag = el('span', 'memory-kind', memoryKindLabel(m.kind));
  // 手写条目值得标出来：它们是用户亲口告诉产品的喜好，
  // 与 AI 提取的观察不同源；AI 条目不标，默认态降噪。
  if (m.source === 'manual') {
    tag.append(el('span', 'memory-source-badge', t('memory.sourceManual')));
  }

  const content = el('span', 'memory-content', m.content);

  const actions = el('div', 'memory-actions');
  const edit = el('button', 'memory-btn');
  edit.type = 'button';
  edit.dataset.act = 'edit';
  edit.title = t('memory.edit');
  edit.append(el('span', undefined, t('memory.edit')));
  const del = el('button', 'memory-btn memory-btn--danger');
  del.type = 'button';
  del.dataset.act = 'delete';
  del.title = t('memory.delete');
  del.append(el('span', undefined, t('memory.delete')));
  actions.append(edit, del);

  row.append(tag, content, actions);
  return row;
}

/** 编辑态：整行换成输入框，Enter/失焦保存，Esc 取消（与话题改名同一套交互）。 */
function startMemoryEdit(row: HTMLElement, m: MemoryRecord): void {
  if (row.dataset.editing === '1') return;
  row.dataset.editing = '1';
  const content = row.querySelector<HTMLElement>('.memory-content');
  if (!content) return;
  const input = el('input', 'rename-input') as HTMLInputElement;
  input.value = m.content;
  input.maxLength = 120;
  input.setAttribute('aria-label', t('memory.edit'));
  content.replaceChildren(input);
  input.focus();
  input.select();

  let done = false;
  const finish = (save: boolean): void => {
    if (done) return;
    done = true;
    delete row.dataset.editing;
    const next = input.value.trim();
    if (!save || next === m.content || !next) {
      void refreshMemoryCard();
      return;
    }
    void api
      .saveMemory(m.id, next, m.kind)
      .then(() => {
        void refreshMemoryCard();
        system(t('memory.saved'));
      })
      .catch((e: unknown) => system(t('memory.failed', { msg: errorMessage(e) })));
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      finish(false);
    }
  });
  input.addEventListener('blur', () => finish(true));
}

/** 拉取记忆并渲染卡片；设置页没开在练习分区时列表也在，开销可忽略。 */
export async function refreshMemoryCard(): Promise<void> {
  const list = byId('f-memories');
  if (!list) return;
  const memories = await api.listMemories().catch(() => [] as MemoryRecord[]);
  const enabled = store.config?.app?.user_profile?.memory_enabled !== false;
  const box = byId<HTMLInputElement>('f-memory-enabled');
  if (box) box.checked = enabled;
  list.classList.toggle('disabled', !enabled);
  renderMemoryCount(memories);
  if (memories.length === 0) {
    const empty = el('div', 'memory-empty', t('memory.empty'));
    list.replaceChildren(empty);
    return;
  }
  list.replaceChildren(...memories.map(memoryRow));
}

/**
 * 档案条数：AI 记的几条 + 你自己写了几条。
 *
 * 上限由后端说了算（core 的 `MEMORY_AI_LIMIT`），前端不自己写一份，
 * 压缩时后端会把实际生效的上限带回来。
 */
function renderMemoryCount(memories: MemoryRecord[]): void {
  const count = byId('f-memory-count');
  if (!count) return;
  const ai = memories.filter((m) => m.source !== 'manual').length;
  const manual = memories.length - ai;
  count.textContent = t('memory.count', { ai, manual });
}

/**
 * 打开档案面板（练习分区的记忆卡）：侧栏身份菜单「我的档案」的落点。
 *
 * 滚动过去并短暂高亮，让人知道点到的东西落在了哪。
 */
export function openMemoryArchive(): void {
  openSettings('practice');
  const card = byId('f-memories')?.closest('.card');
  if (!card) return;
  window.setTimeout(() => {
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.add('card--flash');
    window.setTimeout(() => card.classList.remove('card--flash'), 1200);
  }, 80);
}

/** 更新「未保存」徽标与保存按钮的可用状态。 */
function refreshDirty(): void {
  const dirty = fingerprint(readValues()) !== baseline;
  byId('settings-dirty').classList.toggle('hidden', !dirty);
  byId('btn-save-settings').toggleAttribute('disabled', !dirty);
}

function selectSection(section: SectionId): void {
  currentSection = section;
  // 只动设置页自己的内轨：顶栏一级导航也是 .rail-item，
  // 用全局选择器会把一级导航的高亮一起改掉。
  selectRail(byId('settings-rail'), section);
  for (const node of document.querySelectorAll<HTMLElement>('.settings-section')) {
    node.classList.toggle('hidden', node.dataset.section !== section);
  }
  byId('settings-content').scrollTop = 0;
}

/** 把当前供应商的输入存进草稿，供切回来时恢复。 */
function stashDraft(): void {
  const provider = byId<HTMLSelectElement>('f-provider').value as ProviderId;
  drafts.set(provider, {
    baseUrl: byId<HTMLInputElement>('f-url').value,
    apiKey: byId<HTMLInputElement>('f-key').value,
    modelId: byId<HTMLInputElement>('f-model').value,
  });
}

/** 切到另一家供应商：恢复它的草稿，没有草稿就用预设端点。 */
function applyProvider(next: ProviderId): void {
  const draft = drafts.get(next);
  byId<HTMLInputElement>('f-url').value = draft?.baseUrl ?? providerBaseUrl(next);
  byId<HTMLInputElement>('f-key').value = draft?.apiKey ?? '';
  byId<HTMLInputElement>('f-model').value = draft?.modelId ?? '';
  renderProviderHints();
  renderModelChips(next);
  refreshDirty();
}

function onProviderChange(next: ProviderId): void {
  stashDraft();
  applyProvider(next);
}

function nudge(input: HTMLInputElement, delta: number): void {
  const step = Number(input.step || '1');
  const min = input.min === '' ? -Infinity : Number(input.min);
  const max = input.max === '' ? Infinity : Number(input.max);
  const current = Number(input.value);
  const base = Number.isFinite(current) ? current : 0;
  let next = base + delta * step;
  next = Math.min(max, Math.max(min, next));
  // 小数位跟随 step，避免 0.30000000000000004 这种浮点噪声。
  const decimals = (String(step).split('.')[1] ?? '').length;
  input.value = String(Number(next.toFixed(decimals)));
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** 校验表单；返回第一条错误，没有错误则返回 null。 */
function validate(): { field: string; message: string } | null {
  const values = readValues();
  const info = providerInfos().find((p) => p.id === values.provider);

  if (!values.baseUrl && !info?.base_url) {
    setFieldError('f-url-error', t('settings.needUrl'));
    return { field: 'f-url', message: t('settings.needUrl') };
  }
  if (!values.modelId) {
    setFieldError('f-model-error', t('settings.needModel'));
    return { field: 'f-model', message: t('settings.needModel') };
  }

  const confirm = Number(values.confirmScore);
  const auto = Number(values.autoPassScore);
  if (!Number.isFinite(confirm) || confirm < 0 || confirm > 100) {
    return { field: 'f-confirm', message: t('settings.thresholdRange') };
  }
  if (!Number.isFinite(auto) || auto < 0 || auto > 100) {
    return { field: 'f-auto', message: t('settings.thresholdRange') };
  }
  if (confirm > auto) {
    return { field: 'f-confirm', message: t('settings.confirmAboveAuto') };
  }
  const attempts = Number(values.maxAttempts);
  if (!Number.isFinite(attempts) || attempts < 1) {
    return { field: 'f-max', message: t('settings.maxAttemptsMin') };
  }
  return null;
}

export async function saveSettings(): Promise<void> {
  clearErrors();
  const invalid = validate();
  if (invalid) {
    showSummary(invalid.message);
    byId(invalid.field).focus();
    return;
  }

  const values = readValues();
  const toNumber = (raw: string): number | null => {
    if (!raw) return null;
    const v = Number(raw);
    return Number.isFinite(v) ? v : null;
  };

  // 保存本身单独一段：保存成功之后出的问题（重绘、取角色表）不是「保存失败」，
  // 共用一个 catch 会让配置明明存好了，界面却报一句保存失败。
  try {
    store.config = await api.saveSettings({
      provider: values.provider,
      modelId: values.modelId,
      apiKey: values.apiKey.trim() || null,
      baseUrl: values.baseUrl.trim() || null,
      temperature: toNumber(values.temperature),
      chatModelId: values.chatModelId.trim(),
      chatTemperature: toNumber(values.chatTemperature),
      persona: values.persona,
      language: values.language,
      confirmScore: Number(values.confirmScore),
      autoPassScore: Number(values.autoPassScore),
      maxAttempts: Number(values.maxAttempts),
      ttsEnabled: values.ttsEnabled,
      ttsEngine: values.ttsEngine,
      asrEnabled: values.asrEnabled,
      asrEngine: values.asrEngine,
      asrLanguage: values.asrLanguage.trim() || null,
      // 角色是「表单即目标状态」的一部分：这里不回传，后端就会把它清成默认老师。
      role: store.config?.app?.role ?? null,
    });
  } catch (e) {
    showSummary(errorMessage(e));
    return;
  }

  drafts.clear();
  if (!store.config.tts.enabled) {
    store.autoSpeak = false;
    localStorage.setItem('sololexis.autoSpeak', '0');
  }
  closeSettings(true);
  // 话题与开场白按目标语言下发：换了语言就得重新取一次角色表，否则界面还是旧话题。
  try {
    setRoleInfos(await api.listRoles());
  } catch {
    /* 取不到就保留旧话题，不阻断保存 */
  }
  try {
    renderModel();
    renderGoal();
    renderHeader();
    renderMic();
    // 换语言会换掉预设评分维度，表单里的维度列表要跟着重画。
    renderRubric();
    system(t('settings.saved'));
  } catch (e) {
    // 配置已经存好了：这里只是界面没重画出来，不能报成「保存失败」。
    system(t('settings.savedRefreshFailed', { msg: errorMessage(e) }));
  }
  window.dispatchEvent(new Event('sololexis:settings-saved'));
}

/**
 * 备份全部会话为单个 JSON；会话内容仍由后端导出，避免前端重建格式。
 *
 * 从洞察页挪到设置的数据分区：备份是低频的数据管理动作，
 * 不该在「看趋势」的页面里占一个按钮、还把进度页备注行当反馈位。
 */
export async function backupAllSessions(): Promise<void> {
  const note = byId('settings-backup-note');
  if (note) note.textContent = t('progress.packing');
  try {
    const all = await api.listSessions(1000, 'recent', 'all');
    // 接口当前没有分页游标；达到上限时不能把截断结果声称为全部备份。
    if (all.length >= 1000) throw new Error(t('learning.backupLimit'));
    // 学习记录与聊天同源：统一备份要能一起搬走，读失败就整体不备份，不出残缺文件。
    const learning = { version: 1, units: await loadLearningUnits({ fresh: true }) };
    const sessions: unknown[] = [];
    for (const s of all) {
      const data = await api.exportSession(s.id, 'json');
      try {
        sessions.push(JSON.parse(data.content));
      } catch {
        sessions.push({ topic: s.topic, content: data.content });
      }
    }
    const payload = {
      app: 'sololexis',
      version: 2,
      learning,
      exported_at: new Date().toISOString(),
      sessions,
    };
    downloadFile(
      `sololexis-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8',
    );
    if (note) note.textContent = t('progress.backupDone', { n: sessions.length });
    system(t('progress.backupAnnounce', { n: sessions.length }));
  } catch (e) {
    if (note) note.textContent = t('progress.backupFailed', { msg: errorMessage(e) });
  }
}

/** 拉取供应商可用模型；失败时保留手填路径，不阻断配置。 */
async function fetchModels(): Promise<void> {
  const provider = byId<HTMLSelectElement>('f-provider').value as ProviderId;
  const baseUrl = byId<HTMLInputElement>('f-url').value.trim();
  const apiKey = byId<HTMLInputElement>('f-key').value.trim();
  const btn = byId<HTMLButtonElement>('btn-fetch-models');
  btn.disabled = true;
  btn.textContent = t('settings.fetchingModels');
  try {
    const models = await api.listModels(baseUrl, apiKey);
    modelLists.set(provider, models);
    renderModelChips(provider);
    if (models.length === 0) {
      byId('f-model-hint').textContent = t('settings.modelsEmpty');
    }
  } catch (e) {
    byId('f-model-hint').textContent = `${t('settings.modelsFailed')}${errorMessage(e)}`;
  } finally {
    btn.disabled = false;
    btn.textContent = t('settings.fetchModels');
  }
}

// ---------------------------------------------------------------------------
// 打开 / 关闭
// ---------------------------------------------------------------------------

export function mountSettingsPanel(): void {
  byId('settings-root').innerHTML = settingsMarkup();
  // 内轨用与顶栏一级导航、成长页子页同一套 rail 组件：
  // 同一个产品里只有一种导航长相。
  const railEl = rail(
    SECTION_DEFS.map((def) => ({
      id: def.id,
      label: t(def.labelKey),
      labelKey: def.labelKey,
      icon: def.icon,
      controls: `settings-section-${def.id}`,
      data: { section: def.id },
    })),
    {
      direction: 'vertical',
      label: t('settings.sections'),
      active: currentSection,
      idPrefix: 'settings-tab-',
    },
  );
  byId('settings-rail').replaceChildren(...Array.from(railEl.childNodes));
  bindSettingsEvents();
  // 在别处换了角色，设置面板里的选择器要跟着变（只在设置视图可见时重绘）。
  document.addEventListener('sololexis:role-change', () => {
    if (store.view === 'settings') fillRoleCard();
  });
}

function fillForm(): void {
  const config = store.config;
  const provider = (config?.model.provider ?? 'custom') as ProviderId;
  renderProviderOptions(provider);

  byId<HTMLInputElement>('f-model').value = config?.model.model_id ?? '';
  byId<HTMLInputElement>('f-key').value = '';
  byId<HTMLInputElement>('f-url').value = config?.model.base_url ?? '';
  byId<HTMLInputElement>('f-temp').value = String(config?.model.temperature ?? 0.3);
  byId<HTMLInputElement>('f-chat-model').value = config?.model.chat?.model_id ?? '';
  byId<HTMLInputElement>('f-chat-temp').value =
    config?.model.chat?.temperature === undefined ? '' : String(config.model.chat.temperature);

  const limits = thresholds(store.config);
  setSelect('f-language', config?.app?.language ?? 'en', 'en');
  setActive('f-persona', config?.correction?.persona ?? config?.app.persona ?? 'encouraging');
  byId<HTMLInputElement>('f-confirm').value = String(limits.confirm);
  byId<HTMLInputElement>('f-auto').value = String(limits.auto);
  byId<HTMLInputElement>('f-max').value = String(limits.max);

  byId<HTMLInputElement>('f-tts-enabled').checked = config?.tts?.enabled !== false;
  setSelect('f-tts-engine', config?.tts?.engine ?? 'browser', 'browser');
  byId<HTMLInputElement>('f-asr-enabled').checked = config?.asr?.enabled !== false;
  setSelect('f-asr-engine', config?.asr?.engine ?? 'browser', 'browser');
  setSelect('f-asr-lang', config?.asr?.language ?? '', '');

  setActive('f-theme', store.theme);
  setActive('f-ui-lang', getLang());
  refreshLangPreviewInSettings();

  renderProviderHints();
  renderRubric();
  renderModelChips(provider);
}

/** 下拉兜底：配置里出现当前 UI 未提供的引擎时，回退到可用项。 */
function setSelect(id: string, value: string, fallback: string): void {
  const select = byId<HTMLSelectElement>(id);
  const exists = Array.from(select.options).some((opt) => opt.value === value);
  select.value = exists ? value : fallback;
}

export function openSettings(section?: SectionId): void {
  clearErrors();
  fillForm();
  fillRoleCard();
  baseline = fingerprint(readValues());
  byId('settings-unsaved').classList.add('hidden');
  // 设置是一级视图：进设置就是切到设置视图，不再是盖一层模态。
  showSettingsView();
  // 指定分区时直接落过去（模型芯片点击直达「模型连接」），否则沿用上次停留的分区。
  selectSection(section ?? currentSection);
  refreshDirty();
  void refreshLan();
  void refreshMemoryCard();
  // 不自动聚焦任何控件：落在文本框上会让用户以为那里有错误提示。
}

/**
 * 「对话角色」与「我的成长」两张卡。
 *
 * 角色换人即时生效，不走保存按钮——换人不是配置，是当下的选择。
 */
export function refreshRoleCard(): void {
  fillRoleCard();
}

function fillRoleCard(): void {
  const picker = byId('settings-role-picker');
  if (picker) {
    picker.replaceChildren(rolePicker('settings'));
    const note = byId('settings-role-note');
    if (note) note.textContent = roleRelation(currentRole());
  }
  const profile = byId('settings-profile');
  if (profile) profile.replaceChildren(growthPanel());
  renderAvatarPicker();
}

/**
 * 「我的形象」选择器：化身风格可自选，点一下就保存生效。
 * 保存失败就地提示并保持原选中——风格切换不该有「静默没存上」。
 */
function renderAvatarPicker(): void {
  const strip = byId('settings-avatar');
  if (!strip) return;
  const current = userAvatarStyle(store.config);
  strip.replaceChildren(
    ...USER_AVATARS.map((option) => {
      const card = el('button', `avatar-card${option.id === current ? ' active' : ''}`);
      card.type = 'button';
      card.setAttribute('aria-pressed', String(option.id === current));
      const img = el('div', 'avatar-card-img');
      img.innerHTML = mascotImg(option.mascot, 'avatar-card-src');
      card.append(img, el('span', 'avatar-card-name', t(option.nameKey)));
      card.addEventListener('click', () => {
        if (option.id === userAvatarStyle(store.config)) return;
        void api
          .setAvatar(option.id as UserAvatarStyle)
          .then((cfg) => {
            store.config = cfg;
            renderAvatarPicker();
          })
          .catch((err: unknown) => system(t('settings.avatarFailed', { msg: errorMessage(err) })));
      });
      return card;
    }),
  );
}

/**
 * 关闭设置视图。
 *
 * `force` 为真时直接关（保存成功、用户明确选择丢弃）；否则有未保存改动就拦下来，
 * 在底部展开确认条，让用户选择继续编辑还是丢弃。
 */
export function closeSettings(force = false): void {
  if (!force && fingerprint(readValues()) !== baseline) {
    byId('settings-unsaved').classList.remove('hidden');
    byId('btn-continue-settings').focus();
    return;
  }
  // 只有当前停在设置视图时才回练习，避免在别处误切视图。
  if (store.view === 'settings') showPracticeView();
  byId('settings-unsaved').classList.add('hidden');
  clearErrors();
}

/**
 * 离开设置视图（点别的导航 / Esc / 关闭键）。
 *
 * 有未保存改动时拦下来并返回 false，调用方据此不切换视图；
 * 否则真正离开并返回 true。导航处理器用它保证「改了不保存就走不了」。
 */
export function leaveSettings(): boolean {
  if (fingerprint(readValues()) !== baseline) {
    byId('settings-unsaved').classList.remove('hidden');
    byId('btn-continue-settings').focus();
    return false;
  }
  closeSettings(true);
  return true;
}

function bindSettingsEvents(): void {
  byId('btn-close-settings').addEventListener('click', () => closeSettings());
  byId('btn-cancel-settings').addEventListener('click', () => closeSettings());
  byId('btn-save-settings').addEventListener('click', () => void saveSettings());
  byId('btn-backup').addEventListener('click', () => void backupAllSessions());

  // 设置已从模态提升为视图：没有全屏遮罩可点，离开的脏状态拦截由导航处理器
  // 调用 leaveSettings 承担，这里不再绑定遮罩点击。

  byId('settings-unsaved').addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('#btn-discard-settings')) {
      baseline = fingerprint(readValues());
      closeSettings(true);
    } else if (target.closest('#btn-continue-settings')) {
      byId('settings-unsaved').classList.add('hidden');
      byId('btn-save-settings').focus();
    }
  });

  // 内轨的分区切换：与顶栏一级导航同一套 rail 组件，行为也一致
  // （点哪一项切哪一项，方向键在组内移动）。
  bindRail(byId('settings-rail'), (id) => selectSection(id as SectionId));

  byId<HTMLSelectElement>('f-provider').addEventListener('change', (e) => {
    onProviderChange((e.target as HTMLSelectElement).value as ProviderId);
  });

  byId('btn-fetch-models').addEventListener('click', () => void fetchModels());

  // 分段控件
  for (const groupId of ['f-persona', 'f-theme', 'f-ui-lang']) {
    byId(groupId).addEventListener('click', (e) => {
      const item = (e.target as HTMLElement).closest<HTMLElement>('.segmented-item');
      if (!item?.dataset.value) return;
      setActive(groupId, item.dataset.value);
      if (groupId === 'f-persona') refreshDirty();
      if (groupId === 'f-theme') {
        // 主题即时生效：写本地存储并重绘，不需要等保存。
        setTheme(item.dataset.value as 'system' | 'light' | 'dark');
      }
      if (groupId === 'f-ui-lang') {
        // 界面语言由应用层统一处理（要重绘所有动态区域），用事件通知避免循环依赖。
        document.dispatchEvent(
          new CustomEvent('sololexis:ui-lang', { detail: item.dataset.value }),
        );
      }
    });
  }

  byId('f-language').addEventListener('change', refreshLangPreviewInSettings);

  // 步进器
  byId('settings-content').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-stepper]');
    if (!btn) return;
    const input = byId<HTMLInputElement>(btn.dataset.stepper ?? '');
    if (input) nudge(input, Number(btn.dataset.delta ?? '1'));
  });

  // 任何输入都算改动
  byId('settings-content').addEventListener('input', () => refreshDirty());
  byId('settings-content').addEventListener('change', () => refreshDirty());

  // AI 记住的关于你：走独立的 save_memory / set_memory_enabled 小命令，
  // 不进设置面板的整包草稿（fingerprint 不含这些字段，dirty 不会误亮）。
  byId('f-memory-enabled').addEventListener('change', (e) => {
    const enabled = (e.target as HTMLInputElement).checked;
    void api
      .setMemoryEnabled(enabled)
      .then((cfg) => {
        store.config = cfg;
        // 立即给列表灰/亮反馈，别等下一次拉取。
        byId('f-memories').classList.toggle('disabled', !enabled);
        system(t(enabled ? 'memory.on' : 'memory.off'));
      })
      .catch((err: unknown) => {
        system(t('memory.failed', { msg: errorMessage(err) }));
        byId<HTMLInputElement>('f-memory-enabled').checked = !enabled;
      });
  });
  // 整理档案：去重 + 把超量的 AI 记忆合并回上限之内。
  // 后端算好了合并哪些、留多少，前端只负责把结果讲给用户听。
  byId('btn-memory-compact').addEventListener('click', () => {
    void api
      .compactMemories()
      .then((report) => {
        void refreshMemoryCard();
        system(
          report.compacted
            ? t('memory.compacted', { before: report.before, after: report.after })
            : t('memory.compactNothing'),
        );
      })
      .catch((err: unknown) => system(t('memory.failed', { msg: errorMessage(err) })));
  });
  byId('btn-memory-add').addEventListener('click', () => {
    const input = byId<HTMLInputElement>('f-memory-input');
    const text = input.value.trim();
    if (!text) return;
    const kind = byId<HTMLSelectElement>('f-memory-kind').value || 'fact';
    void api
      .saveMemory(null, text, kind)
      .then(() => {
        input.value = '';
        void refreshMemoryCard();
        system(t('memory.saved'));
      })
      .catch((err: unknown) => system(t('memory.failed', { msg: errorMessage(err) })));
  });
  // 输入框里回车也能提交：添加是高频小动作，别让手离开键盘。
  byId('f-memory-input').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    byId<HTMLButtonElement>('btn-memory-add').click();
  });
  byId('f-memories').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('.memory-btn');
    const row = btn?.closest<HTMLElement>('.memory-row');
    const id = row?.dataset.id;
    if (!btn || !row || !id) return;
    if (btn.dataset.act === 'delete') {
      void api
        .deleteMemory(id)
        .then(() => {
          void refreshMemoryCard();
          system(t('memory.deleted'));
        })
        .catch((err: unknown) => system(t('memory.failed', { msg: errorMessage(err) })));
      return;
    }
    if (btn.dataset.act === 'edit') {
      const content = row.querySelector<HTMLElement>('.memory-content')?.textContent?.trim() ?? '';
      const kindTag = row.querySelector<HTMLElement>('.memory-kind')?.textContent?.trim() ?? '';
      // 反查 kind：展示名 → key → 原值
      const kind =
        Object.entries(MEMORY_KIND_KEYS).find(([, key]) => t(key) === kindTag)?.[0] ?? 'fact';
      startMemoryEdit(row, { id, content, kind, updated_at: 0 });
    }
  });
}
