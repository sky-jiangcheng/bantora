/**
 * 学习工作台的语音作答：把说的话转成文字填进草稿。
 *
 * 与聊天输入框的麦克风（`ui/voice.ts`）分开：那条路绑定全局 `micState` 和固定输入框，
 * 学习面板有自己的按钮和状态，复用同一份 `micState` 会让两个界面互相抢状态。
 *
 * 这里**只做转写**：不保存音频、不评发音、不自动提交。转出来的文字由用户自己
 * 看一眼、改一改再提交——语音是输入方式，不是替代作答的证据。
 */
import { api, desktopReady } from '../bridge';
import { store } from '../state/store';
import { blobToBase64, startRecording } from './recorder';
import { createBrowserAsr, type BrowserAsrOptions } from './browser';

export type DictationState = 'idle' | 'starting' | 'listening' | 'transcribing';

/** 失败原因只给代号：文案由调用方按自己的语言写，模块不持有任何 UI 文案。 */
export interface DictationFailure {
  kind: 'unsupported' | 'record' | 'transcribe' | 'empty';
  /** 原始错误信息，仅用于排查与附在提示后面。 */
  detail?: string;
}

export interface DictationOptions {
  /** 识别语种（BCP-47）；每次开始录音时调用，配置改了不用重建。 */
  lang: () => string;
  onState?: (state: DictationState) => void;
  /** 转写成功的文本，已 trim；不会为空串。 */
  onText: (text: string) => void;
  onError: (failure: DictationFailure) => void;
  /** 布局与测试注入；生产环境用真实录音、转写与浏览器识别。 */
  deps?: Partial<DictationDeps>;
}

/**
 * 只依赖「能停的录音」与「能开关的识别器」，不绑定 `Recorder` / `BrowserAsr` 的全部方法：
 * 实现层以后加 cancel / abort 这类能力，不用回来改这里；测试也不必造出整套对象。
 */
interface StoppableRecorder {
  stop: () => Promise<Blob>;
}

interface Recognizer {
  supported: () => boolean;
  start: (options: BrowserAsrOptions) => void;
  stop: () => void;
}

interface DictationDeps {
  ready: boolean;
  record: () => Promise<StoppableRecorder>;
  transcribe: (audio: string) => Promise<{ text: string }>;
  browserAsr: () => Recognizer;
  /** 当前 ASR 引擎；配置缺失时按 http（桌面端默认）处理。 */
  engine: () => 'browser' | 'http';
}

export interface Dictation {
  /** 点一下开始、再点一下停止并转写；正在准备或转写时忽略。 */
  toggle: () => Promise<void>;
  state: () => DictationState;
}

export function createDictation(options: DictationOptions): Dictation {
  const deps: DictationDeps = {
    ready: desktopReady,
    record: startRecording,
    transcribe: (audio) => api.transcribe(audio),
    browserAsr: (): Recognizer => (store.browserAsr ??= createBrowserAsr()),
    engine: () => (store.config?.asr?.engine === 'browser' ? 'browser' : 'http'),
    ...options.deps,
  };

  let state: DictationState = 'idle';
  let recorder: StoppableRecorder | null = null;

  const setState = (next: DictationState) => {
    state = next;
    options.onState?.(next);
  };

  const deliver = (raw: string) => {
    const text = raw.trim();
    if (!text) {
      options.onError({ kind: 'empty' });
      return;
    }
    options.onText(text);
  };

  const startHttp = async () => {
    setState('starting');
    try {
      recorder = await deps.record();
      setState('listening');
    } catch (e) {
      recorder = null;
      setState('idle');
      options.onError({ kind: 'record', detail: e instanceof Error ? e.message : String(e) });
    }
  };

  const finishHttp = async () => {
    const active = recorder;
    recorder = null;
    if (!active) {
      setState('idle');
      return;
    }
    setState('transcribing');
    try {
      const blob = await active.stop();
      if (blob.size === 0) {
        options.onError({ kind: 'empty' });
        return;
      }
      const result = await deps.transcribe(await blobToBase64(blob));
      deliver(result.text ?? '');
    } catch (e) {
      options.onError({ kind: 'transcribe', detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setState('idle');
    }
  };

  const startBrowser = () => {
    const asr = deps.browserAsr();
    if (!asr.supported()) {
      options.onError({ kind: 'unsupported' });
      return;
    }
    setState('listening');
    asr.start({
      lang: options.lang(),
      // 中间结果不回填：学习作答要的是完整句子，逐字跳动会打断用户的思路。
      onResult: (text, isFinal) => {
        if (isFinal) deliver(text);
      },
      onError: (message) => {
        setState('idle');
        options.onError({ kind: 'transcribe', detail: message });
      },
      onEnd: () => setState('idle'),
    });
  };

  const toggle = async () => {
    if (!deps.ready) {
      options.onError({ kind: 'unsupported' });
      return;
    }
    if (state === 'starting' || state === 'transcribing') return;
    if (state === 'listening') {
      if (deps.engine() === 'browser') deps.browserAsr().stop();
      else await finishHttp();
      return;
    }
    if (deps.engine() === 'browser') startBrowser();
    else await startHttp();
  };

  return { toggle, state: () => state };
}
