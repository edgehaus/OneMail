// OneMail · 通知:Telegram、Webhook、浏览器通知;转发状态
import { $, api, badge, esc, fmtDate, state, toast } from './core.js';
import { pageSettings } from './settings.js';
import { togglePanel, wireToggle } from './ui.js';

// Telegram 通知:一块。机器人(全系统一个,管理员配置)+ 自己的绑定
function tgBotForm(r) {
  // 不用 <form>:绑定后整块是表单,不能嵌套
  return `<div class="inline-form">
      <input id="tgToken" type="password" placeholder="${r && r.bot ? '输入新的 Bot Token' : 'Bot Token，例如 123456789:AAH…'}" autocomplete="off">
      <button class="primary" type="button" id="tgSave">保存</button>
    </div>
    <ol class="steps">
      <li>在 Telegram 中打开 <a href="https://t.me/BotFather" target="_blank" rel="noopener">@BotFather</a>，发送 <code>/newbot</code> 创建机器人</li>
      <li>将返回的 Bot Token 填入上方并保存</li>
    </ol>`;
}
function tgPanel(s) {
  const desc = '新邮件到达时推送至 Telegram';
  if (!s.tg_bot) return togglePanel({ id: 'tgUser', title: 'Telegram 通知', on: false, locked: true, body: '',
    desc: state.me.is_admin ? '需先在「管理中心 → 通知服务」配置 Telegram 机器人' : '管理员尚未配置 Telegram 机器人' });
  if (!s.tg_bound) return togglePanel({ id: 'tgUser', title: 'Telegram 通知', desc, on: false, body: `
      <p class="hint">点击「绑定 Telegram」后，在机器人对话中点击「开始」完成绑定。</p>
      <div class="btn-row"><button class="primary" type="button" id="tgBind">绑定 Telegram</button></div>
      <p class="muted sm hidden" id="tgWait">等待 Telegram 确认，完成后页面将自动刷新。</p>` });
  return togglePanel({ id: 'tgUser', tag: 'form', attrs: 'data-sec', title: 'Telegram 通知', desc, on: true, body: `
      <p class="status-line">${badge('ok', '已绑定')}<span class="muted">机器人 @${esc(s.tg_bot)}</span></p>
      <label class="check"><input type="checkbox" name="tg_body" ${s.tg_body ? 'checked' : ''}> 推送正文摘要</label>
      <label class="check"><input type="checkbox" name="tg_bulk" ${s.tg_bulk ? 'checked' : ''}> 推送群发及订阅类邮件</label>
      <div class="actions"><button class="primary" type="submit">保存</button><button type="button" id="tgTest">发送测试消息</button></div>` });
}
function hookPanel(s) {
  return togglePanel({ id: 'hookPanel', tag: 'form', attrs: 'data-sec data-reload="notify"', title: 'Webhook 推送', on: !!s.hook_url,
    desc: '新邮件到达时推送至 Bark 等服务', body: `
    <label>推送地址<input name="hook_url" type="url" value="${esc(s.hook_url)}" placeholder="https://api.day.app/你的 Key" required></label>
    <p class="hint">以 POST 方式发送 JSON，包含 title、body、from、subject、code 等字段。</p>
    <div class="actions"><button class="primary" type="submit">保存</button>${s.hook_url ? '<button type="button" id="hookTest">发送测试推送</button>' : ''}</div>` });
}
// 浏览器通知:开关只存在本机;页面开着(包括在后台)时收到新邮件弹出
const NOTIFY_KEY = 'om_notify';
const notifyOn = () => { try { return 'Notification' in window && Notification.permission === 'granted' && localStorage.getItem(NOTIFY_KEY) === '1'; } catch { return false; } };
const notifySet = (on) => { try { localStorage.setItem(NOTIFY_KEY, on ? '1' : '0'); } catch {} };
function browserPanel() {
  if (!('Notification' in window)) return '';
  const denied = Notification.permission === 'denied';
  return togglePanel({ id: 'browserPanel', title: '浏览器通知', on: notifyOn(), locked: denied,
    desc: denied ? '浏览器已禁止本站通知，请在浏览器设置中允许' : '页面打开时，新邮件到达弹出系统通知', body: '' });
}
function wireNotify() {
  if ($('#hookTest')) $('#hookTest').onclick = async (e) => {
    e.target.disabled = true;
    try { await api('/hook/test', { method: 'POST' }); toast('已发送测试推送'); } catch (x) { toast(x.message, 'err'); }
    e.target.disabled = false;
  };
  const hp = $('#hookPanel');
  if (hp) wireToggle(hp, { active: !!hp.hook_url.defaultValue, off: async () => {
    try { await api('/settings', { method: 'POST', json: { hook_url: '' } }); toast('已关闭 Webhook 推送'); pageSettings('notify'); return true; } catch (x) { toast(x.message, 'err'); return false; }
  } });
  const cb = $('#browserPanel [data-toggle]');
  if (cb) cb.onchange = async () => {
    if (!cb.checked) { notifySet(false); toast('已关闭浏览器通知'); return; }
    const p = await Notification.requestPermission();
    if (p !== 'granted') { cb.checked = false; toast('浏览器未允许通知', 'err'); return; }
    notifySet(true); toast('已开启浏览器通知');
  };
}

function wireTgBot(after) {
  const save = async (token) => {
    try { const x = await api('/admin/telegram', { method: 'POST', json: { token } }); toast(x.note); after(); } catch (x) { toast(x.message, 'err'); }
  };
  const go = () => { const t = $('#tgToken').value.trim(); if (t) save(t); else $('#tgToken').focus(); };
  if ($('#tgSave')) $('#tgSave').onclick = go;
  if ($('#tgToken')) $('#tgToken').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
  if ($('#tgChange')) $('#tgChange').onclick = () => { $('#tgChangeBox').classList.toggle('hidden'); $('#tgChangeBox input')?.focus(); };
  if ($('#tgClear')) $('#tgClear').onclick = () => { if (confirm('停用后将解除所有账号的 Telegram 绑定。确认停用？')) save(''); };
}

// 转发状态:目标邮箱验证状态 + 最近一次转发记录;可以发测试信
const VERIFY = { verified: ['ok', '已验证'], pending: ['warn', '待验证'], missing: ['bad', '未提交'] };
function verifyBadge(v) { return VERIFY[v] ? badge(...VERIFY[v]) : ''; }
function fwdStatusPanel(s) {
  const st = s.fwd_status;
  const line = !st ? `${badge('neutral', '暂无转发记录')}`
    : st.ok ? `${badge('ok', '转发正常')}<span class="muted">最近转发 ${fmtDate(st.at, true)}</span>`
      : `${badge('bad', '转发失败')}<span class="muted">${fmtDate(st.at, true)} · ${esc(st.detail)}</span>`;
  const v = s.fwd_verify;
  const btns = v && v !== 'verified' ? `<button class="primary" type="button" id="fwdVerify">${v === 'pending' ? '重新发送验证邮件' : '重新提交'}</button>`
    : state.me.can_resend ? '<button class="primary" type="button" id="fwdTest">发送测试邮件</button>' : '';
  const verify = !v ? '' : v === 'verified'
    ? `<p class="status-line">${verifyBadge(v)}<span class="muted">${esc(s.fwd_to)} 已通过验证</span></p>`
    : `<p class="status-line">${verifyBadge(v)}<span class="muted">${v === 'pending' ? `验证邮件已发送至 ${esc(s.fwd_to)}，点击邮件中的链接后开始转发` : '目标地址未提交到 Cloudflare'}</span></p>`;
  return `<section class="panel">
    <h2>转发状态</h2>
    ${verify}
    <p class="status-line">${line}</p>
    ${btns ? `<div class="actions">${btns}</div>` : ''}
  </section>`;
}

export { NOTIFY_KEY, VERIFY, browserPanel, fwdStatusPanel, hookPanel, notifyOn, notifySet, tgBotForm, tgPanel, verifyBadge, wireNotify, wireTgBot };
