// 验证码识别:先用规则找「验证码」「code」等字样前后的数字;找不到、并且管理员开了 AI 辅助时,再交给 Workers AI。
// AI 给的结果必须原样出现在邮件里才采用,避免它编一个出来。

// 明确是验证码的说法:后面跟字母数字混合的也认(如 A7K29Q)
const STRONG = /验证码|校验码|驗證碼|动态码|动态密码|确认码|激活码|安全码|登录码|verification code|security code|confirmation code|login code|sign[- ]in code|one[- ]time (?:pass)?code|one[- ]time password|passcode|\bOTP\b|認証コード|確認コード|인증 ?번호|인증 ?코드|código de verificación|code de vérification|bestätigungscode/gi;
// 宽泛的说法(code、PIN):只认纯数字,避免把优惠码当成验证码
const WEAK = /\bcode\b|\bPIN\b/gi;

const NUM = /(?<![\w.\-/@#:$¥€£])(\d{4,8}|\d{3}[ -]\d{3})(?![\w\-/@%]|[.:,]\d)/;
const MIXED = /(?<![\w.\-/@#:])((?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{4,8}|\d{4,8}|\d{3}[ -]\d{3})(?![\w\-/@%]|[.:,]\d)/;
const YEAR = /^(19|20)\d\d$/;

export function plainText(p) {
  const html = (p.html || '').replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#?\w+;/g, ' ');
  return (p.text || html).replace(/[ \t ]+/g, ' ');
}

const pick = (win, re, last) => {
  const all = [...win.matchAll(new RegExp(re.source, 'g'))].map((m) => m[1]).filter((c) => !YEAR.test(c));
  return (last ? all.pop() : all[0]) || '';
};

export function ruleCode(subject, text) {
  const s = `${subject || ''}\n${text || ''}`.slice(0, 6000);
  for (const [kw, re] of [[STRONG, MIXED], [WEAK, NUM]]) {
    for (const m of s.matchAll(kw)) {
      const end = m.index + m[0].length;
      // 「验证码：123456」「code is 123456」:关键字后面 40 个字符内
      let c = pick(s.slice(end, end + 40), re, false);
      // 「123456 is your code」「123456 是你的验证码」:关键字前面 30 个字符内
      if (!c) c = pick(s.slice(Math.max(0, m.index - 30), m.index).split('\n').pop(), re, true);
      if (c) return c.replace(/[ -]/g, '');
    }
  }
  return '';
}

const looksLikeCode = (s) => new RegExp(STRONG.source, 'i').test(s) || new RegExp(WEAK.source, 'i').test(s);

async function aiCode(env, subject, text) {
  const body = text.replace(/\s+/g, ' ').slice(0, 3000);
  const r = await env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
    messages: [
      { role: 'system', content: 'Extract the verification / login / one-time code from the email. Reply with JSON only: {"code":"..."} or {"code":""} if there is none. A code is 4-8 letters or digits with no spaces. Never invent one.' },
      { role: 'user', content: `Subject: ${subject}\n\n${body}` },
    ],
    temperature: 0,
    max_tokens: 24,
  });
  const out = typeof r === 'string' ? r : r?.response ?? '';
  const c = (typeof out === 'string' ? out.match(/"code"\s*:\s*"([^"]*)"/)?.[1] : out?.code) || '';
  // 必须原样出现在邮件里
  return /^[A-Za-z0-9]{4,8}$/.test(c) && `${subject}\n${body}`.includes(c) ? c : '';
}

// p: postal-mime 解析结果。返回验证码或 ''
export async function extractCode(env, p) {
  if (!env.CODE_ON) return '';
  const subject = p.subject || '';
  const text = plainText(p);
  const c = ruleCode(subject, text);
  if (c) return c;
  if (!env.CODE_AI || !env.AI || !looksLikeCode(`${subject}\n${text.slice(0, 3000)}`)) return '';
  try { return await aiCode(env, subject, text); } catch (e) { console.error('ai code failed', e.message); return ''; }
}
