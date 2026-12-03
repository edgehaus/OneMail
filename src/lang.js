// 服务端发出的文字(Telegram 推送、自动回复默认内容)按用户语言选中文或英文
export const L = (lang, zh, en) => (lang === 'en' ? en : zh);

// 网页当前语言(X-Lang);没有时看浏览器语言(Accept-Language)
export const pageLang = (request) => {
  const x = request.headers.get('X-Lang');
  return x === 'zh' || x === 'en' ? x : '';
};
export const browserLang = (request) => {
  const a = (request.headers.get('Accept-Language') || '').trim();
  return a ? (/^zh/i.test(a) ? 'zh' : 'en') : '';
};

// 用户还没有记录语言时，跟管理员一致;都没有就用中文
export async function userLang(env, u) {
  if (u?.lang) return u.lang;
  const a = await env.DB.prepare("SELECT lang FROM users WHERE is_admin = 1 AND lang != '' ORDER BY id LIMIT 1").first();
  return a?.lang || 'zh';
}
