// Webhook 推送:新邮件 POST 一段 JSON 到每个人自己填的地址。
// 字段兼容 Bark(title、body、url、copy、autoCopy),其他服务按需读取 from、subject、code 等。

export function hookPayload(env, u, info) {
  const f = info.from || {};
  const who = f.name || f.address || '未知发件人';
  const subject = info.subject || '(无主题)';
  const url = info.id && /^https:\/\//.test(env.APP_URL || '') ? `${env.APP_URL}/#msg/${info.id}` : undefined;
  const j = {
    title: info.code ? `验证码 ${info.code}` : who,
    body: info.code ? `${who}：${subject}` : subject,
    url,
    id: info.id, mailbox: u.address, to: info.rcpt,
    from: f.address || '', from_name: f.name || '',
    subject, snippet: info.snippet || '', code: info.code || '',
  };
  if (info.code) { j.copy = info.code; j.autoCopy = '1'; }
  return j;
}

export async function hookPush(env, u, info) {
  const r = await fetch(u.hook_url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'User-Agent': 'OneMail' },
    body: JSON.stringify(hookPayload(env, u, info)),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
}
