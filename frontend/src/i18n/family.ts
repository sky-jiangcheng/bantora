/**
 * 「磨句家族」的文案：角色会说话，所以文案也归家族管。
 *
 * 单独成文件而不是塞进 zh.ts / en.ts，是为了和界面文案解耦：
 * 家族成员增减时只改这里，不动主字典。
 */

export const familyZh: Record<string, string> = {
  'family.empty.sessions': '还没有练习记录。开一句，小卡就跟你练上了。',
  'family.empty.timeline': '还没有练习轨迹。练一轮，这里会记下每一步。',
  'family.empty.progress': '还没有打分记录。练一轮就能看到趋势。',
  'family.empty.records': '还没有可回看的分轮记录，先聊几句。',
  'family.empty.restore': '这个会话还没有消息，直接开始作答吧。',

  'family.score.pass': '这句可以了。',
  'family.score.retry': '再来一遍，这句我们再磨一下。',

  'family.listening': '正在听…',

  'family.who.kou': '阿叩',
  'family.who.grey': '格瑞',
  'family.who.ka': '小卡',
  'family.who.mum': '妈妈',
  'family.who.dad': '爸爸',
  'family.who.pulu': '噗噜',
  'family.who.yi': '小译',
  'family.who.hint': '磨句家族',

  'family.role.kou': '就是你——整个产品里的主角',
  'family.role.grey': '帮你纠错的严谨老师',
  'family.role.ka': '你的同桌，最爱和你八卦',
  'family.role.mum': '总在催你早睡的那个',
  'family.role.dad': '带你运动、带你修东西的那个',
  'family.role.pulu': '窗台上的小鹦鹉，天真好逗',
  'family.role.yi': '坐在旁边的中文提示助手',

  'family.settings.title': '磨句家族',
  'family.settings.note': '界面里的每个角色都有分工，认脸比记图标快。',

  // --- 等级与奖牌 ---
  'profile.name': '阿叩',
  'profile.level': 'Lv.{level}',
  'profile.best': '最高 {score} 分',
  'profile.editName': '点击编辑你的名字',
  'profile.namePlaceholder': '输入你的名字，留空恢复默认',
  'profile.nameSaved': '已改名为「{name}」',
  'profile.nameReset': '已恢复默认名字「{name}」',
  'profile.nameFailed': '改名没保存上：{msg}',

  'award.crown': '通关 {count} 次',
  'award.unlock': '再通关 {need} 次解锁 {role}',
  'role.locked': '通关 {need} 次解锁',
  'role.pickHint': '通关 = 一轮作答 ≥ {confirm} 分。攒够次数就能解锁新的陪练。',

  // --- 我的成长：通关说明与解锁路线 ---
  'growth.levelNote': '累计 {total} 分 · 距 Lv.{next} 还差 {need} 分',
  'growth.crownLabel': '次通关',
  'growth.nextUnlock': '下一个解锁：{role} · 再通关 {need} 次',
  'growth.allUnlocked': '全部陪练角色都解锁了 🎉',
  'growth.ruleTitle': '怎样算通关？',
  'growth.rulePassTag': '≥ {confirm} 分',
  'growth.rulePassTitle': '通关，皇冠 +1',
  'growth.rulePassNote': '达标确认、自动放行都算',
  'growth.ruleRetryTag': '不到 {confirm} 分',
  'growth.ruleRetryTitle': '需要修改',
  'growth.ruleRetryNote': '改写再交，每轮最多 {max} 次；改到达标仍算通关',
  'growth.ruleReleaseTag': '{max} 次用完',
  'growth.ruleReleaseTitle': '未达标放行',
  'growth.ruleReleaseNote': '本轮结束，但不计通关',
  'growth.roadTitle': '陪练解锁路线',
  'growth.roadUnlocked': '已解锁',
  'growth.roadLocked': '通关 {need} 次',
  'growth.crownTip': '通关 {count} 次 · 一轮作答 ≥ {confirm} 分算通关 1 次',
  'role.lockedTip': '通关 {need} 次解锁 · 一轮作答 ≥ {confirm} 分算通关 1 次',

};

export const familyEn: Record<string, string> = {
  'family.empty.sessions': 'No practice yet — say one sentence and Ka is in.',
  'family.empty.timeline': 'No trail yet — one round records every step.',
  'family.empty.progress': 'No scores yet — one round shows the trend.',
  'family.empty.records': 'No round-by-round scores yet — chat a few turns.',
  'family.empty.restore': 'No messages in this session yet — just start answering.',

  'family.score.pass': "That's it.",
  'family.score.retry': 'One more go — let us polish this line.',

  'family.listening': 'Listening…',

  'family.who.kou': 'Kou',
  'family.who.grey': 'Grey',
  'family.who.ka': 'Ka',
  'family.who.mum': 'Mum',
  'family.who.dad': 'Dad',
  'family.who.pulu': 'Pulu',
  'family.who.yi': 'Yi',
  'family.who.hint': 'The SentenceCraft family',

  'family.role.kou': 'You — the main character of the whole app',
  'family.role.grey': 'The strict proofreader',
  'family.role.ka': 'Your seatmate, always up for gossip',
  'family.role.mum': 'The one who nags you into bed',
  'family.role.dad': 'The one who fixes things with you',
  'family.role.pulu': 'The little parrot on the windowsill',
  'family.role.yi': 'The Chinese-tutoring buddy sitting next to you',

  'family.settings.title': 'The SentenceCraft family',
  'family.settings.note': 'Every character has a job — recognising faces is faster than reading icons.',

  // --- level & medals ---
  'profile.name': 'Kou',
  'profile.level': 'Lv.{level}',
  'profile.best': 'Best {score}',
  'profile.editName': 'Click to edit your name',
  'profile.namePlaceholder': 'Type your name; leave empty for the default',
  'profile.nameSaved': 'Name updated to "{name}"',
  'profile.nameReset': 'Name reset to the default "{name}"',
  'profile.nameFailed': "Couldn't save the name: {msg}",

  'award.crown': 'Cleared {count}×',
  'award.unlock': '{need} more clears to unlock {role}',
  'role.locked': 'Unlocks after {need} clears',
  'role.pickHint': 'A clear = one turn scoring ≥ {confirm}. Collect clears to unlock new partners.',

  'growth.levelNote': 'Total {total} pts · {need} more to Lv.{next}',
  'growth.crownLabel': 'clears',
  'growth.nextUnlock': 'Next up: {role} · {need} more clears',
  'growth.allUnlocked': 'Every partner is unlocked 🎉',
  'growth.ruleTitle': 'What counts as a clear?',
  'growth.rulePassTag': '≥ {confirm} pts',
  'growth.rulePassTitle': 'Clear · crown +1',
  'growth.rulePassNote': 'Confirmed and auto-pass both count',
  'growth.ruleRetryTag': 'under {confirm}',
  'growth.ruleRetryTitle': 'Needs revision',
  'growth.ruleRetryNote': 'Rewrite and resend — up to {max} tries a round; passing later still clears',
  'growth.ruleReleaseTag': '{max} tries used',
  'growth.ruleReleaseTitle': 'Released below pass',
  'growth.ruleReleaseNote': 'The round ends, but no crown',
  'growth.roadTitle': 'Partner unlock path',
  'growth.roadUnlocked': 'Unlocked',
  'growth.roadLocked': '{need} clears',
  'growth.crownTip': '{count} clears · a round scores {confirm}+ = 1 clear',
  'role.lockedTip': 'Unlocks at {need} clears · a round scores {confirm}+ = 1 clear',

};

export const familyJa: Record<string, string> = {
  'family.empty.sessions': 'まだ練習記録がありません。一言話せばカーが相手をします。',
  'family.empty.timeline': 'まだ軌跡がありません。1ラウンドで各ステップが記録されます。',
  'family.empty.progress': 'まだ採点記録がありません。1ラウンドで傾向が見えます。',
  'family.empty.records': 'まだラウンドごとの記録がありません。数ターン話してみましょう。',
  'family.empty.restore': 'このセッションはまだメッセージがありません。そのまま回答を始めてください。',

  'family.score.pass': 'これで十分です。',
  'family.score.retry': 'もう一度。この一文をもう少し磨きましょう。',

  'family.listening': '聞き取り中…',

  'family.who.kou': 'コウ',
  'family.who.grey': 'グレイ',
  'family.who.ka': 'カー',
  'family.who.mum': 'お母さん',
  'family.who.dad': 'お父さん',
  'family.who.pulu': 'プル',
  'family.who.yi': 'イー',
  'family.who.hint': 'SentenceCraft ファミリー',

  'family.role.kou': 'あなた自身——このアプリの主人公',
  'family.role.grey': '間違いを直してくれる厳しい先生',
  'family.role.ka': '隣の席の同級生。噂話が大好き',
  'family.role.mum': '早く寝なさいと急かす人',
  'family.role.dad': '運動や修理に連れ出してくれる人',
  'family.role.pulu': '窓辺の小さなインコ。無邪気で可愛い',
  'family.role.yi': '隣に座っている中国語のヒント役',

  'family.settings.title': 'SentenceCraft ファミリー',
  'family.settings.note': '画面の登場人物にはそれぞれ役割があります。アイコンより顔で覚えるほうが早いです。',

  'profile.name': 'コウ',
  'profile.editName': '名前をタップして編集',
  'profile.namePlaceholder': '名前を入力（空でデフォルトに戻す）',
  'profile.nameSaved': '「{name}」に変更しました',
  'profile.nameReset': 'デフォルトの「{name}」に戻しました',
  'profile.nameFailed': '名前を保存できませんでした：{msg}',
  'profile.level': 'Lv.{level}',
  'profile.best': '最高 {score} 点',

  'award.crown': '{count} 回クリア',
  'award.unlock': 'あと {need} 回クリアで {role} を解放',
  'role.locked': 'あと {need} 回クリアで解放',
  'role.pickHint': 'クリア = 1回の回答が {confirm} 点以上。稼げると新しい相手が解禁されます。',

  'growth.levelNote': '累計 {total} 点 · Lv.{next} まであと {need} 点',
  'growth.crownLabel': '回クリア',
  'growth.nextUnlock': '次の解放：{role} · あと {need} 回クリア',
  'growth.allUnlocked': 'パートナーは全員解放されました 🎉',
  'growth.ruleTitle': 'クリアの条件は？',
  'growth.rulePassTag': '{confirm} 点以上',
  'growth.rulePassTitle': 'クリア、クラウン +1',
  'growth.rulePassNote': '「合格確認」も「自動合格」も数えます',
  'growth.ruleRetryTag': '{confirm} 点未満',
  'growth.ruleRetryTitle': '要修正',
  'growth.ruleRetryNote': '書き直して再提出、1 ラウンド最大 {max} 回。後で合格すればクリア',
  'growth.ruleReleaseTag': '{max} 回を使い切り',
  'growth.ruleReleaseTitle': '合格ライン未満で終了',
  'growth.ruleReleaseNote': 'ラウンドは終わり、クリアには数えません',
  'growth.roadTitle': 'パートナー解放ルート',
  'growth.roadUnlocked': '解放済み',
  'growth.roadLocked': 'あと {need} 回クリア',
  'growth.crownTip': '{count} 回クリア · 1 回の回答が {confirm} 点以上で 1 クリア',
  'role.lockedTip': 'あと {need} 回クリアで解放 · 1 回の回答が {confirm} 点以上で 1 クリア',

};

export const familyDe: Record<string, string> = {
  'family.empty.sessions': 'Noch keine Übung — ein Satz und Ka ist dabei.',
  'family.empty.timeline': 'Noch kein Verlauf — eine Runde hält jeden Schritt fest.',
  'family.empty.progress': 'Noch keine Bewertungen — eine Runde zeigt den Trend.',
  'family.empty.records': 'Noch keine Rundenbewertungen — ein paar Züge reichen.',
  'family.empty.restore': 'Diese Sitzung hat noch keine Nachrichten — einfach antworten.',

  'family.score.pass': 'Das passt.',
  'family.score.retry': 'Noch einmal — wir feilen an diesem Satz.',

  'family.listening': 'Hört zu…',

  'family.who.kou': 'Kou',
  'family.who.grey': 'Grey',
  'family.who.ka': 'Ka',
  'family.who.mum': 'Mama',
  'family.who.dad': 'Papa',
  'family.who.pulu': 'Pulu',
  'family.who.yi': 'Yi',
  'family.who.hint': 'Die SentenceCraft-Familie',

  'family.role.kou': 'Du — die Hauptfigur der ganzen App',
  'family.role.grey': 'Der strenge Korrektor',
  'family.role.ka': 'Deine Sitznachbarin, immer für Klatsch zu haben',
  'family.role.mum': 'Die dich ins Bett nörgelt',
  'family.role.dad': 'Der mit dir Dinge repariert',
  'family.role.pulu': 'Der kleine Papagei auf der Fensterbank',
  'family.role.yi': 'Der Chinesisch-Helfer an deiner Seite',

  'family.settings.title': 'Die SentenceCraft-Familie',
  'family.settings.note': 'Jede Figur hat eine Aufgabe — Gesichter merkt man sich schneller als Symbole.',

  'profile.name': 'Kou',
  'profile.editName': 'Klicken, um deinen Namen zu bearbeiten',
  'profile.namePlaceholder': 'Namen eingeben; leer lassen für den Standard',
  'profile.nameSaved': 'Name geändert zu „{name}“',
  'profile.nameReset': 'Name auf Standard „{name}“ zurückgesetzt',
  'profile.nameFailed': 'Name konnte nicht gespeichert werden: {msg}',
  'profile.level': 'Lv.{level}',
  'profile.best': 'Bestes {score}',

  'award.crown': '{count}× geschafft',
  'award.unlock': 'Noch {need}× geschafft für {role}',
  'role.locked': 'Nach {need}× geschafft freigeschaltet',
  'role.pickHint': 'Ein Durchgang = eine Antwort mit ≥ {confirm} Punkten. Sammeln schaltet neue Partner frei.',

  'growth.levelNote': 'Gesamt {total} · noch {need} Punkte bis Lv.{next}',
  'growth.crownLabel': '× geschafft',
  'growth.nextUnlock': 'Nächstes Ziel: {role} · noch {need}× geschafft',
  'growth.allUnlocked': 'Alle Partner sind freigeschaltet 🎉',
  'growth.ruleTitle': 'Was zählt als geschafft?',
  'growth.rulePassTag': '≥ {confirm} Pkt.',
  'growth.rulePassTitle': 'Geschafft · Krone +1',
  'growth.rulePassNote': 'Bestätigt und automatisch bestanden zählen beide',
  'growth.ruleRetryTag': 'unter {confirm}',
  'growth.ruleRetryTitle': 'Überarbeiten',
  'growth.ruleRetryNote': 'Neu schreiben und senden, bis zu {max} Versuche pro Runde; später bestanden zählt noch',
  'growth.ruleReleaseTag': '{max} Versuche verbraucht',
  'growth.ruleReleaseTitle': 'Unter der Grenze beendet',
  'growth.ruleReleaseNote': 'Die Runde endet, aber ohne Krone',
  'growth.roadTitle': 'Freischaltweg der Partner',
  'growth.roadUnlocked': 'Freigeschaltet',
  'growth.roadLocked': 'noch {need}× geschafft',
  'growth.crownTip': '{count}× geschafft · eine Runde mit {confirm}+ Punkten = 1× geschafft',
  'role.lockedTip': 'Ab {need}× geschafft frei · eine Runde mit {confirm}+ Punkten = 1× geschafft',

};

export const familyEs: Record<string, string> = {
  'family.empty.sessions': 'Aún sin práctica: di una frase y Ka se pone.',
  'family.empty.timeline': 'Aún sin rastro: una ronda registra cada paso.',
  'family.empty.progress': 'Aún sin puntuaciones: una ronda muestra la tendencia.',
  'family.empty.records': 'Aún sin puntuaciones por ronda: charla unos turnos.',
  'family.empty.restore': 'Esta sesión aún no tiene mensajes: empieza a responder.',

  'family.score.pass': 'Eso es.',
  'family.score.retry': 'Otra vez: pulimos esta frase.',

  'family.listening': 'Escuchando…',

  'family.who.kou': 'Kou',
  'family.who.grey': 'Grey',
  'family.who.ka': 'Ka',
  'family.who.mum': 'Mamá',
  'family.who.dad': 'Papá',
  'family.who.pulu': 'Pulu',
  'family.who.yi': 'Yi',
  'family.who.hint': 'La familia SentenceCraft',

  'family.role.kou': 'Tú: el protagonista de toda la app',
  'family.role.grey': 'El corrector estricto',
  'family.role.ka': 'Tu compañera de pupitre, siempre lista para el cotilleo',
  'family.role.mum': 'La que te insiste para que te acuestes',
  'family.role.dad': 'El que arregla cosas contigo',
  'family.role.pulu': 'El lorito de la ventana',
  'family.role.yi': 'El ayudante de chino sentado a tu lado',

  'family.settings.title': 'La familia SentenceCraft',
  'family.settings.note': 'Cada personaje tiene su papel: las caras se recuerdan antes que los iconos.',

  'profile.name': 'Kou',
  'profile.editName': 'Toca para editar tu nombre',
  'profile.namePlaceholder': 'Escribe tu nombre; déjalo vacío para el predeterminado',
  'profile.nameSaved': 'Nombre cambiado a «{name}»',
  'profile.nameReset': 'Nombre restablecido al predeterminado «{name}»',
  'profile.nameFailed': 'No se pudo guardar el nombre: {msg}',
  'profile.level': 'Lv.{level}',
  'profile.best': 'Mejor {score}',

  'award.crown': '{count}× superadas',
  'award.unlock': '{need} más para desbloquear {role}',
  'role.locked': 'Se desbloquea tras {need} superadas',
  'role.pickHint': 'Superar = una respuesta de ≥ {confirm} puntos. Acumula para desbloquear compañeros.',

  'growth.levelNote': 'Total {total} · faltan {need} para Lv.{next}',
  'growth.crownLabel': 'superadas',
  'growth.nextUnlock': 'Siguiente: {role} · {need} superadas más',
  'growth.allUnlocked': '¡Todos los compañeros están desbloqueados! 🎉',
  'growth.ruleTitle': '¿Qué cuenta como ronda superada?',
  'growth.rulePassTag': '≥ {confirm} pts',
  'growth.rulePassTitle': 'Superada · corona +1',
  'growth.rulePassNote': 'Cuenta tanto «aprobado» como «aprobado automático»',
  'growth.ruleRetryTag': 'menos de {confirm}',
  'growth.ruleRetryTitle': 'Requiere corrección',
  'growth.ruleRetryNote': 'Reescribe y envía de nuevo, hasta {max} intentos por ronda; si luego supera, cuenta',
  'growth.ruleReleaseTag': '{max} intentos usados',
  'growth.ruleReleaseTitle': 'Cerrada sin superar',
  'growth.ruleReleaseNote': 'La ronda termina, pero sin corona',
  'growth.roadTitle': 'Ruta para desbloquear compañeros',
  'growth.roadUnlocked': 'Desbloqueado',
  'growth.roadLocked': '{need} superadas',
  'growth.crownTip': '{count}× superadas · una ronda con {confirm}+ puntos = 1 superada',
  'role.lockedTip': 'Se desbloquea tras {need} superadas · una ronda con {confirm}+ puntos = 1 superada',

};
