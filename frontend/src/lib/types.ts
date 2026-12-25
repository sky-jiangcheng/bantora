/** 前端局部类型：只描述界面形态，不承载领域规则。 */

/**
 * 对话气泡的角色。
 *
 * `hint` 是陪练里额外出现的那个说中文的角色（小译）：
 * 它只做中文提示，不进英语对话的上下文。
 */
export type Role = 'user' | 'coach' | 'hint' | 'system';

/**
 * 界面上的对话气泡类型：`translation` 是翻译模式下贴在用户气泡下的译文，
 * 它属于用户那条消息，不作为独立一轮出现。
 */
export type MessageRole = Role | 'translation';

/**
 * 一级视图：练习、复盘、成长、设置。
 *
 * 四者同一层级，但讲的是不同尺度：
 * - 练习：这一轮在跟谁练、说了什么；
 * - 复盘：这一段会话的回看（得分轨迹与状态机明细）；
 * - 成长：全部历史的学习计划、能力评估、错题本与练习趋势；
 * - 设置：全局配置。
 *
 * 「这一段」与「全部」分属两级导航，不再混在同一组 tab 里。
 */
export type View = 'practice' | 'review' | 'growth' | 'settings';

/**
 * 输入区模式：对话（陪练）与写作。
 *
 * 翻译已并入对话：两者是同一段会话里的两种输入语言，由 `InputLang` 决定，
 * 不再各占一个模式。独立的「助力」同样早已并入对话（打分异步补写）。
 * 旧数据里的 boost / translate 会话恢复时都映射回对话（SessionMode 保留
 * 这两个值仅为历史数据兼容）。
 */
export type Mode = 'coach' | 'writing';

/**
 * 对话模式里这一句的输入语言。
 *
 * - `target`：用目标语言说，走陪练链路（更优表达 + 异步打分）；
 * - `native`：用母语说，走翻译链路（译文 + 对方接话，跳过打分）。
 *
 * 两种语言共用同一段会话上下文，切换不换会话。
 */
export type InputLang = 'target' | 'native';

/** 主题选择。 */
export type Theme = 'system' | 'light' | 'dark';

/** 界面语言。 */
export type Lang = 'zh' | 'en' | 'ja' | 'de' | 'es';

/** 语音输入状态；识别结果只回填输入框，不自动提交。 */
export type MicState = 'idle' | 'starting' | 'listening' | 'transcribing';
