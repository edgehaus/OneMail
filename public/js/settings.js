// OneMail · 个人设置
import { isEn, lang, setLang } from './i18n.js';
import { $, $$, DAY_MS, api, copyText, esc, fmtDate, fmtDay, fmtSize, icon, page, state, toast } from './core.js';
import { browserPanel, fwdStatusPanel, hookPanel, tgPanel, wireNotify } from './notify.js';
import { clientPanel } from './temp.js';
import { fwdModeField, head, openPage, togglePanel, wire, wireToggle } from './ui.js';

// ---------- 个人设置：分类标签页，和管理中心同一种结构 ----------
const SETTINGS_TABS = [
  ['account', '账户', 'user'], ['lang', '语言', 'globe'], ['security', '安全', 'shield'], ['forward', '转发设置', 'forward'],
  ['autoreply', '自动回复', 'autoreply'], ['notify', '通知', 'bell'], ['client', '客户端', 'devices'], ['api', 'API', 'code'],
];

// API 令牌
function apiPanel(tokens) {
  const base = location.origin + '/api';
  const rows = tokens.map((k) => `<tr><td>${esc(k.name || '—')}</td><td><code>${esc(k.hint)}</code></td><td>${fmtDate(k.created_at)}</td><td>${k.last_used ? fmtDate(k.last_used) : '—'}</td>
    <td class="op"><button type="button" class="icon-btn xs danger" data-del-token="${esc(k.id)}" title="删除">${icon('trash')}</button></td></tr>`).join('');
  return `
    <section class="panel">
      <h2>API 令牌</h2>
      <form class="inline-form" id="tokenForm"><input name="name" placeholder="名称，例如 脚本" maxlength="60" autocomplete="off"><button class="primary" type="submit">${icon('plus')}生成令牌</button></form>
      <div class="token-new hidden" id="tokenNew"><code id="tokenVal"></code><button type="button" id="tokenCopy">${icon('copy')}复制</button><span class="muted sm">只显示这一次</span></div>
      ${tokens.length ? `<div class="table-wrap"><table class="tbl mini"><thead><tr><th>名称</th><th>令牌</th><th>创建时间</th><th>最近使用</th><th class="op"></th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}
    </section>
    <section class="panel">
      <h2>接口</h2>
      <table class="tbl mini api-ref"><tbody>
        <tr><td><code>GET /codes/latest?to=&amp;wait=30</code></td><td>最新验证码</td></tr>
        <tr><td><code>GET /messages?folder=inbox&amp;q=</code></td><td>邮件列表</td></tr>
        <tr><td><code>GET /messages/{id}</code></td><td>邮件详情</td></tr>
        <tr><td><code>POST /send</code></td><td>发信</td></tr>
        ${state.me.is_admin ? '<tr><td><code>POST /admin/users</code></td><td>新建用户</td></tr>' : ''}
      </tbody></table>
      <pre class="api-eg"><code>curl -H "Authorization: Bearer om_…" \\
  "${esc(base)}/codes/latest?wait=30"</code></pre>
    </section>`;
}
async function pageSettings(tab = 'account') {
  // 「客户端」只在管理员启用 IMAP 服务后出现:没有 IMAP 时客户端收不到信,配置没有意义
  const tabs = SETTINGS_TABS.filter((t) => (!t[3] || state.me.is_admin) && (t[0] !== 'client' || state.me.imap) && (t[0] !== 'forward' || state.me.fwd_on));
  if (!tabs.some((t) => t[0] === tab)) tab = 'account';
  const s = await api('/settings');
  const tokens = tab === 'api' ? (await api('/tokens')).tokens : [];
  const pct = s.quota_mb ? Math.min(100, (s.used / (s.quota_mb * 1048576)) * 100) : 0;
  const body = {
    account: `
    <section class="panel">
      <h2>用量</h2>
      <div class="usage">
        <div><div class="muted sm">存储</div><div class="big">${fmtSize(s.used)}<span class="muted"> / ${s.quota_mb ? s.quota_mb + ' MB' : '不限'}</span></div>
          ${s.quota_mb ? `<div class="meter"><span style="width:${pct}%"></span></div>` : ''}</div>
        <div><div class="muted sm">最近 24 小时发信</div><div class="big">${s.sent_24h}<span class="muted"> / ${s.send_limit ? s.send_limit + ' 封' : '不限'}</span></div></div>
      </div>
    </section>
    <form class="panel" data-sec>
      <h2>个人资料</h2>
      <label>邮箱地址<input value="${esc(state.me.address)}" disabled></label>
      <label>显示名称<input name="name" value="${esc(s.name)}" maxlength="80"></label>
      <label>签名<textarea name="signature" rows="4">${esc(s.signature)}</textarea></label>
      <div class="actions"><button class="primary" type="submit">保存</button></div>
    </form>`,
    lang: `
    <section class="panel" id="langPanel">
      <h2>语言</h2>
      <div class="seg seg-lg"><label><input type="radio" name="ui_lang" value="zh" ${isEn ? '' : 'checked'}><span>中文</span></label><label><input type="radio" name="ui_lang" value="en" ${isEn ? 'checked' : ''}><span>English</span></label></div>
    </section>`,
    security: `
    <form class="panel" id="pwForm2">
      <h2>修改密码</h2>
      <label>原密码<input name="old" type="password" autocomplete="current-password" required></label>
      <label>新密码<input name="password" type="password" autocomplete="new-password" minlength="10" required placeholder="至少 10 位"></label>
      <div class="actions"><button class="primary" type="submit">修改密码</button><span class="error" id="pwErr"></span></div>
    </form>`,
    forward: `
    ${togglePanel({ id: 'fwdPanel', tag: 'form', attrs: 'data-sec data-reload="forward"', on: !!s.fwd_to,
      title: '邮件转发', desc: '将收到的邮件自动转发至外部邮箱', summary: s.fwd_to ? t(`转发到 ${s.fwd_to}`) : '', body: `
      <label>转发到<input name="fwd_to" type="email" value="${esc(s.fwd_to)}" placeholder="例如 you@gmail.com" required></label>
      ${fwdModeField(s.fwd_mode)}
      <label class="check"><input type="checkbox" name="fwd_keep" ${s.fwd_keep ? 'checked' : ''}> 转发后保留本地副本</label>
      <div class="actions"><button class="primary" type="submit">保存</button></div>` })}
    ${s.fwd_to ? fwdStatusPanel(s) : ''}`,
    autoreply: `
    <form class="panel" data-sec>
      <h2>自动回复</h2>
      <label class="switch"><input type="checkbox" name="ar_on" ${s.ar_on ? 'checked' : ''}><span class="track"></span>开启自动回复</label>
      <label>主题<input name="ar_subject" value="${esc(s.ar_subject)}" placeholder="留空则使用「自动回复：原主题」"></label>
      <label>内容<textarea name="ar_body" rows="5" placeholder="你好，我这几天休假，回来后会尽快回复你。">${esc(s.ar_body)}</textarea></label>
      <label>截止日期<input name="ar_until" type="date" value="${s.ar_until ? fmtDay(s.ar_until - 1) : ''}"></label>
      <div class="actions"><button class="primary" type="submit">保存</button></div>
    </form>`,
    client: clientPanel(),
    api: apiPanel(tokens),
    notify: tgPanel(s) + hookPanel(s) + browserPanel(),
  }[tab];
  page.innerHTML = `<div class="pg-col">${head('设置')}
  <div class="blk tabs" role="tablist">${tabs.map(([k, t, ic]) => `<a data-stab="${k}" class="${k === tab ? 'on' : ''}">${icon(ic, 'sm')}${t}</a>`).join('')}</div>
  <div class="pg-stack">${body}</div></div>`;
  wire();
  if (tab === 'notify') wireNotify();
  $$('[data-stab]', page).forEach((a) => (a.onclick = () => openPage('settings/' + a.dataset.stab)));
  $$('[data-copy]', page).forEach((b) => (b.onclick = () => copyText(b.dataset.copy)));
  if ($('[data-goto-send]', page)) $('[data-goto-send]', page).onclick = () => openPage('admin/send');
  if ($('#tgBind')) $('#tgBind').onclick = async () => {
    const w = window.open('', '_blank'); // 先开窗口，避免被浏览器当成弹窗拦掉
    try {
      const { url } = await api('/tg/link', { method: 'POST' });
      if (w) w.location = url; else location.href = url;
    } catch (x) { if (w) w.close(); toast(x.message, 'err'); return; }
    $('#tgWait').classList.remove('hidden');
    let n = 0;
    const t = setInterval(async () => {
      if (++n > 100 || !$('#tgWait')) { clearInterval(t); return; }
      const x = await api('/settings').catch(() => null);
      if (x && x.tg_bound) { clearInterval(t); toast('已绑定 Telegram'); pageSettings('notify'); }
    }, 3000);
  };
  if ($('#fwdVerify')) $('#fwdVerify').onclick = async (e) => {
    e.target.disabled = true;
    try { const x = await api('/fwd/verify', { method: 'POST' }); toast(x.status === 'verified' ? '该地址已通过验证' : '验证邮件已发送'); pageSettings('forward'); }
    catch (x) { toast(x.message, 'err'); e.target.disabled = false; }
  };
  if ($('#fwdTest')) $('#fwdTest').onclick = async () => {
    const b = $('#fwdTest');
    b.disabled = true; b.textContent = '发送中…';
    try {
      const { at } = await api('/fwd/test', { method: 'POST' });
      b.textContent = '等待转发结果…';
      for (let n = 0; n < 20; n++) {
        await new Promise((r) => setTimeout(r, 3000));
        if (!$('#fwdTest')) return;
        const x = await api('/settings').catch(() => null);
        if (x?.fwd_status && x.fwd_status.at >= at) { toast(x.fwd_status.ok ? '转发成功' : '转发失败，详见转发状态'); pageSettings('forward'); return; }
      }
      toast('1 分钟内未收到转发结果，请稍后刷新或在「记录」中查看'); pageSettings('forward');
    } catch (x) { toast(x.message, 'err'); b.disabled = false; b.textContent = '发送测试邮件'; }
  };
  if ($('#tgTest')) $('#tgTest').onclick = async () => {
    try { await api('/tg/test', { method: 'POST' }); toast('测试消息已发送'); } catch (x) { toast(x.message, 'err'); }
  };
  wireToggle($('#fwdPanel'), { active: !!s.fwd_to, off: async () => {
    if (!confirm('关闭后将停止转发。确认关闭？')) return false;
    try { await api('/settings', { method: 'POST', json: { fwd_to: '' } }); toast('已关闭转发'); pageSettings('forward'); return true; } catch (x) { toast(x.message, 'err'); return false; }
  } });
  wireToggle($('#tgUser'), { active: !!s.tg_bound, off: async () => {
    if (!confirm('解除绑定后将停止推送。确认解除？')) return false;
    try { await api('/tg/unbind', { method: 'POST' }); toast('已关闭 Telegram 通知'); pageSettings('notify'); return true; } catch (x) { toast(x.message, 'err'); return false; }
  } });
  $$('form[data-sec]', page).forEach((form) => (form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form), j = {};
    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === 'checkbox') j[el.name] = el.checked;
      else if (el.name === 'ar_until') j.ar_until = el.value ? new Date(el.value + 'T00:00:00').getTime() + DAY_MS : 0;
      else j[el.name] = f.get(el.name);
    }
    try {
      await api('/settings', { method: 'POST', json: j }); state.me = await api('/me');
      toast('已保存'); if (form.dataset.reload) pageSettings(form.dataset.reload);
    } catch (x) { toast(x.message, 'err'); }
  }));
  if ($('#tokenForm')) $('#tokenForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const { token } = await api('/tokens', { method: 'POST', json: { name: e.target.name.value } });
      await pageSettings('api');
      $('#tokenVal').textContent = token;
      $('#tokenNew').classList.remove('hidden');
      $('#tokenCopy').onclick = () => copyText(token);
    } catch (x) { toast(x.message, 'err'); }
  };
  $$('[data-del-token]', page).forEach((b) => (b.onclick = async () => {
    if (!confirm('删除后使用该令牌的程序将无法访问。确认删除？')) return;
    try { await api('/tokens/' + b.dataset.delToken, { method: 'DELETE' }); pageSettings('api'); } catch (x) { toast(x.message, 'err'); }
  }));
  // 语言只存在本机,选中即生效
  $$('#langPanel input', page).forEach((r) => (r.onchange = () => { if (r.value !== lang) setLang(r.value); }));
  if ($('#pwForm2')) $('#pwForm2').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    $('#pwErr').textContent = '';
    try { await api('/password', { method: 'POST', json: { old: f.get('old'), password: f.get('password') } }); e.target.reset(); toast('密码已修改，其他设备需重新登录'); }
    catch (x) { $('#pwErr').textContent = x.message; }
  };
}

export { SETTINGS_TABS, pageSettings };
