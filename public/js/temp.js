// OneMail · 临时邮箱、客户端设置
import { t } from './i18n.js';
import { $, $$, api, badge, copyText, esc, fmtDate, fmtDay, icon, page, state, toast } from './core.js';
import { searchEl } from './list.js';
import { editDialog, filterBar, head, searchBox, tblFoot, wire, wireList } from './ui.js';

// ---------- 临时邮箱 ----------
// 默认规则(=兜底规则)当前送到哪，用来显示自动地址的去向
let tempDefaults = null;
function defaultChips() {
  // 自动登记的地址跟随默认规则:纯文字,和表头左对齐
  const d = tempDefaults;
  if (!d) return '跟随默认规则';
  const parts = [];
  if (d.box) parts.push(d.box === state.me.address ? '我的邮箱' : esc(d.box));
  if (d.fwd) parts.push(`转发到 ${esc(d.fwd)}`);
  return parts.join('、') || '退回';
}

function tempBar(items) {
  const now = Date.now();
  const n = (f) => items.filter(f).length;
  const exp = (a) => a.expires_at && a.expires_at < now;
  return filterBar([['all', '全部', items.length], ['on', '使用中', n((a) => a.enabled && !exp(a))], ['off', '已停用', n((a) => !a.enabled)], ['exp', '已过期', n((a) => a.enabled && exp(a))]],
    [['1:desc', '按最近收信'], ['2:desc', '按收到数量'], ['3:asc', '按地址']]);
}

function tempRows(items, showOwner, reload) {
  if (!items.length) return `<div class="blk"><div class="empty small">${icon('mailclock')}<p>暂无临时地址</p></div></div>`;
  const now = Date.now();
  const rows = items.map((a) => {
    const expired = a.expires_at && a.expires_at < now;
    const to = a.auto ? defaultChips() : a.owner === state.me.address ? '我的邮箱' : esc(a.owner || '');
    const exp = a.expires_at ? (expired ? badge('warn', '已过期') : `${fmtDay(a.expires_at)} 到期`) : '永久';
    return `<tr data-q="${esc((a.address + ' ' + a.note + ' ' + a.fwd_to + ' ' + (a.owner || '')).toLowerCase())}" data-st="${!a.enabled ? 'off' : expired ? 'exp' : 'on'}" data-s1="${a.last_at || 0}" data-s2="${a.hits}" data-s3="${esc(a.address)}">
      <td><div class="addr-cell"><strong>${esc(a.address)}</strong><button class="icon-btn xs" data-copy="${esc(a.address)}" title="复制">${icon('copy')}</button></div>${a.note ? `<div class="muted sm">${esc(a.note)}</div>` : ''}</td>
      ${showOwner ? `<td>${esc(a.owner || '—')}</td>` : ''}
      <td>${to}</td>
      <td>${exp}</td>
      <td class="num">${a.hits}<div class="muted sm">${a.last_at ? '最近 ' + fmtDate(a.last_at) : '还没收到'}</div></td>
      <td class="op"><button type="button" class="lnk" data-tedit="${esc(a.address)}">编辑</button></td>
      <td class="op"><label class="switch" title="${a.enabled ? '已启用，点击停用' : '已停用，点击启用'}"><input type="checkbox" data-ttoggle="${esc(a.address)}" ${a.enabled ? 'checked' : ''} aria-label="启用 ${esc(a.address)}"><span class="track"></span></label></td>
      <td class="op"><button type="button" class="lnk danger" data-tdel="${esc(a.address)}">删除</button></td></tr>`;
  }).join('');
  setTimeout(() => wireTemp(items, reload));
  return `<div class="blk"><div class="table-wrap"><table class="tbl"><thead><tr><th>地址</th>${showOwner ? '<th>所属账号</th>' : ''}<th>送到</th><th>有效期</th><th class="num">收到</th><th class="op">操作</th><th class="op">状态</th><th class="op">删除</th></tr></thead><tbody class="temp-rows">${rows}</tbody></table></div>${tblFoot(items.length, '个')}</div>`;
}

function wireTemp(items, reload) {
  $$('[data-copy]', page).forEach((b) => (b.onclick = () => copyText(b.dataset.copy)));
  $$('[data-ttoggle]', page).forEach((b) => (b.onchange = async () => {
    try { await api(`/temp/${encodeURIComponent(b.dataset.ttoggle)}`, { method: 'PATCH', json: { enabled: b.checked } }); toast(b.checked ? '已启用' : '已停用'); reload(); } catch (x) { b.checked = !b.checked; toast(x.message, 'err'); }
  }));
  $$('[data-tdel]', page).forEach((b) => (b.onclick = async () => {
    if (!confirm(`确认删除 ${b.dataset.tdel}？已收到的邮件将保留。`)) return;
    try { await api(`/temp/${encodeURIComponent(b.dataset.tdel)}`, { method: 'DELETE' }); reload(); } catch (x) { toast(x.message, 'err'); }
  }));
  $$('[data-tedit]', page).forEach((b) => (b.onclick = () => {
    const a = items.find((x) => x.address === b.dataset.tedit);
    editDialog(`编辑 ${a.address}`, `
      <label>备注<input name="note" value="${esc(a.note)}" placeholder="用途说明（选填）"></label>
      <label>有效期<select name="days"><option value="keep">不改(${a.expires_at ? fmtDay(a.expires_at) + ' 到期' : '永久'})</option><option value="0">改成永久</option><option value="1">从现在起 1 天</option><option value="7">从现在起 7 天</option><option value="30">从现在起 30 天</option></select></label>`, async (f) => {
      const j = { note: f.get('note') };
      if (f.get('days') !== 'keep') j.days = Number(f.get('days'));
      await api(`/temp/${encodeURIComponent(a.address)}`, { method: 'PATCH', json: j });
      toast('已保存'); reload();
    });
  }));
}

function newTempDialog(domain) {
  editDialog('新建临时地址', `
    <label>地址
      <div class="addr-input"><input name="local" placeholder="留空自动生成" autocomplete="off" autocapitalize="off" spellcheck="false"><span class="suffix">@${esc(domain)}</span>
      <button type="button" class="icon-btn" data-rand title="随机生成一个">${icon('dice')}</button></div></label>
    <div class="form-grid">
      <label>备注<input name="note" placeholder="用途说明（选填）" maxlength="100"></label>
      <label>有效期<select name="days"><option value="0">永久</option><option value="1">1 天</option><option value="7">7 天</option><option value="30">30 天</option><option value="90">90 天</option></select></label>
    </div>`, async (f) => {
    const r = await api('/temp', { method: 'POST', json: { local: f.get('local'), note: f.get('note'), days: Number(f.get('days')) } });
    state.me = await api('/me');
    await pageTemp();
    copyText(r.address);
  }, '创建');
  $('#editBody [data-rand]').onclick = () => {
    const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
    $('#editForm').local.value = [...crypto.getRandomValues(new Uint8Array(10))].map((n) => abc[n % abc.length]).join('');
  };
}

async function pageTemp() {
  const all = state.me.is_admin && state.tempAll;
  const { items, domain, defaults, catch_all_on } = await api('/temp' + (all ? '?all=1' : ''));
  tempDefaults = defaults || null;
  const anyOn = catch_all_on !== false;
  page.innerHTML = `<div class="pg-col">${head('临时邮箱', !state.me.is_admin ? `可直接用以下格式收信：<code>${t('任意名称')}.${esc(state.me.address.split('@')[0])}@${esc(domain)}</code>` : anyOn ? `任意前缀均可收信：<code>*@${esc(domain)}</code>` : '仅已创建的临时地址可收信', `
    ${searchBox('tempQ', '搜索地址或备注')}
    ${state.me.is_admin ? `<label class="check"><input type="checkbox" id="tempAll" ${all ? 'checked' : ''}> 所有人的</label>` : ''}
    <button class="primary" id="newTemp">${icon('plus')}新建</button>`)}
    ${tempBar(items)}
    ${tempRows(items, all, pageTemp)}
  </div>`;
  wire();
  $('#newTemp').onclick = () => newTempDialog(domain);
  if ($('#tempAll')) $('#tempAll').onchange = (e) => { state.tempAll = e.target.checked; pageTemp(); };
  wireList($('.temp-rows', page), { searchEl: $('#tempQ'), sortEl: $('#sortSel', page) });
}

// ---------- 在 Foxmail / Outlook 里使用 ----------
// Cloudflare Workers 开不了 IMAP/POP3 服务：默认客户端收信靠「转发到外部邮箱」;
// 管理员部署了 IMAP 网关(可选组件)并在管理中心启用后，这里显示 IMAP 服务器。发信走 Resend 的 SMTP
function clientPanel() {
  const me = state.me;
  const row = (k, v, copy = true) => `<tr><td class="muted nowrap">${k}</td><td><div class="addr-cell"><code>${esc(v)}</code>${copy ? `<button class="icon-btn xs" type="button" data-copy="${esc(v)}" title="复制">${icon('copy')}</button>` : ''}</div></td></tr>`;
  const pass = me.is_admin
    ? 'Resend API Key（建议为每个账号单独创建 Sending access 权限的 Key）'
    : 'Resend API Key（请向管理员获取）';
  return `<section class="panel">
    <h2>在 Foxmail / Outlook 中使用</h2>
    <div class="subs">
    <div class="sub"><h3>收信</h3>
    ${me.imap ? `<div class="table-wrap"><table class="tbl mini"><tbody>
      ${row('收件服务器（IMAP）', me.imap.host)}
      ${row('端口', String(me.imap.port))}
      ${row('加密', `SSL/TLS（或 143 + STARTTLS）`, false)}
      ${row('用户名', me.address)}
      <tr><td class="muted nowrap">密码</td><td class="sm">本邮箱的登录密码</td></tr>
    </tbody></table></div>
    <p class="hint">客户端中删除的邮件移至垃圾箱，在垃圾箱中删除为彻底删除。不支持新建文件夹。</p>`
      : `<p class="hint">本服务不提供 IMAP/POP3。请在「转发设置」中转发至 Gmail、QQ 邮箱等，再在客户端中添加该邮箱。</p>`}</div>
    <div class="sub"><h3>发信</h3>
    ${me.can_send ? '' : `<p class="hint">发信服务未启用${me.is_admin ? `，<a data-goto-send>前往启用</a>` : ''}</p>`}
    <div class="table-wrap"><table class="tbl mini"><tbody>
      ${row('发件服务器（SMTP）', 'smtp.resend.com')}
      ${row('端口', '465')}
      ${row('加密', 'SSL/TLS（或 587 + STARTTLS）', false)}
      ${row('用户名', 'resend')}
      <tr><td class="muted nowrap">密码</td><td class="sm">${pass}</td></tr>
      ${row('发件人地址', me.address)}
    </tbody></table></div></div>
    </div>
  </section>`;
}

export { clientPanel, defaultChips, newTempDialog, pageTemp, tempBar, tempDefaults, tempRows, wireTemp };
