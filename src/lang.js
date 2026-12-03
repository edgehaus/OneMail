// 服务端发出的文字(Telegram 推送、自动回复默认内容)按用户界面语言选中文或英文
export const L = (lang, zh, en) => (lang === 'en' ? en : zh);
