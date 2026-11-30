// OneMail · 管理中心
import { t } from './i18n.js';
import { cf } from './compose.js';
import { $, $$, DAY_MS, DEFAULT_LOGO, ago, api, applyBrand, avatar, badge, brandName, copyText, esc, fmtDate, fmtSize, icon, page, state, toast } from './core.js';
import { searchEl } from './list.js';
import { tgBotForm, verifyBadge, wireTgBot } from './notify.js';
import { editDialog, filterBar, fwdModeField, head, openPage, rowCols, searchBox, swField, tblFoot, togglePanel, wire, wireList, wireToggle } from './ui.js';

// ---------- 管理中心 ----------
const ADMIN_TABS = [
  ['overview', '概览', 'chart'], ['users', '账号管理', 'users'], ['brand', '品牌设置', 'palette'],
  ['receive', '收信规则', 'route'], ['send', '发信设置', 'send'], ['forward', '转发服务', 'forward'], ['notify', '通知服务', 'bell'],
  ['storage', '存储设置', 'db'], ['imap', 'IMAP 服务', 'devices'], ['logs', '记录', 'history'],
];

async function pageAdmin(tab = 'overview') {
  if (!state.me.is_admin) return;
  if (!ADMIN_TABS.some((t) => t[0] === tab)) tab = 'overview';
  page.innerHTML = `<div class="pg-col">${head('管理中心')}
    <div class="blk tabs" role="tablist">${ADMIN_TABS.map(([k, t, ic]) => `<a data-tab="${k}" class="${k === tab ? 'on' : ''}">${icon(ic, 'sm')}${t}</a>`).join('')}</div>
    <div class="pg-stack" id="tabBody"><div class="blk"><div class="empty small"><p>加载中…</p></div></div></div></div>`;
  wire();
  $$('[data-tab]', page).forEach((a) => (a.onclick = () => openPage('admin/' + a.dataset.tab)));
  await ADMIN[tab]($('#tabBody'));
}

const LOG_KINDS = {
  login: ['ok', '登录成功'], login_fail: ['bad', '登录失败'], deliver: ['ok', '已投递'], reject: ['neutral', '已退回'],
  forward: ['ok', '已转发'], forward_fail: ['bad', '转发失败'], quota: ['warn', '邮箱已满'], autoreply: ['ok', '自动回复'],
  autoreply_fail: ['bad', '自动回复失败'], tg_fail: ['bad', '推送失败'], hook_fail: ['bad', '推送失败'], send: ['ok', '已发送'], send_fail: ['bad', '发送失败'],
};

const ADMIN = {
  async overview(el) {
    const o = await api('/admin/overview');
    const days = Array.from({ length: 14 }, (_, i) => { const d = 13 - i; const r = o.days.find((x) => x.d === d) || {}; return { d, recv: r.recv || 0, sent: r.sent || 0 }; });
    const max = Math.max(1, ...days.map((x) => Math.max(x.recv, x.sent)));
    const label = (d) => { const t = new Date(Date.now() - d * DAY_MS); return `${t.getMonth() + 1}/${t.getDate()}`; };
    const tile = (k, v, sub = '') => `<div class="blk tile"><div class="muted sm">${k}</div><div class="tile-v">${v}</div>${sub ? `<div class="muted sm">${sub}</div>` : ''}</div>`;
    const alerts = [];
    if (!o.can_send) alerts.push(`<div class="blk alert">${icon('send')}<span>发信服务未启用，目前只能发给本站地址。</span><a data-goto="send">前往设置</a></div>`);
    if (o.fwd_fail_7d) alerts.push(`<div class="blk alert bad">${icon('forward')}<span>最近 7 天有 ${o.fwd_fail_7d} 次转发失败，可能是目标地址未在 Cloudflare 完成验证。</span><a data-goto="logs">查看记录</a></div>`);
    el.innerHTML = `${alerts.join('')}
      <div class="tiles">
        ${tile('账号', o.users, o.disabled ? `${o.disabled} 个已停用` : '全部正常')}
        ${tile('24 小时收信', o.recv_24h)}
        ${tile('24 小时发信', o.sent_24h)}
        ${tile('存储', fmtSize(o.storage), `${o.messages} 封信`)}
        ${tile('临时地址', o.temps, `别名与群组 ${o.aliases} 个`)}
        ${tile('7 天退信', o.rejects_7d)}
      </div>
      <div class="two">
        <section class="panel">
          <div class="chart-head"><h2>最近 14 天收发</h2><span class="legend"><i class="sw"></i>收件<i class="sw s2"></i>发件</span></div>
          <div class="bars" role="img" aria-label="最近 14 天每天收信、发信数量">
            ${days.map((x) => `<div class="bar-col" tabindex="0"><div class="bar" style="height:${(x.recv / max) * 100}%"></div><div class="bar s2" style="height:${(x.sent / max) * 100}%"></div><div class="tip">${label(x.d)}<br>收信 ${x.recv} · 发信 ${x.sent}</div></div>`).join('')}
          </div>
          <div class="bar-axis"><span>${label(13)}</span><span>${label(7)}</span><span>今天</span></div>
          <details class="sm"><summary class="muted">查看数据</summary><table class="tbl mini"><thead><tr><th>日期</th><th class="num">收信</th><th class="num">发信</th></tr></thead><tbody>${days.slice().reverse().map((x) => `<tr><td>${label(x.d)}</td><td class="num">${x.recv}</td><td class="num">${x.sent}</td></tr>`).join('')}</tbody></table></details>
        </section>
        <section class="panel">
          <h2>收信最多的地址 <span class="muted sm">最近 30 天</span></h2>
          ${o.top.length ? `<ol class="rank">${o.top.map((t) => `<li><code>${esc(t.address)}</code><span class="num">${t.n}</span></li>`).join('')}</ol>` : '<p class="muted">暂无数据</p>'}
        </section>
      </div>
      <div class="two">
        <section class="panel">
          <h2>常见发件人 <span class="muted sm">最近 30 天</span></h2>
          ${o.senders.length ? `<div class="hbars">${o.senders.map((t) => `<div class="hbar-row" title="${esc(t.address)}">
            <span class="hbar-name">${esc(t.name || t.address)}</span>
            <span class="hbar-track"><span style="width:${(t.n / o.senders[0].n) * 100}%"></span></span>
            <span class="num">${t.n}</span></div>`).join('')}</div>` : '<p class="muted">暂无数据</p>'}
        </section>
        <section class="panel">
          <h2>最近 24 小时发信</h2>
          <p class="big">${o.sent_24h}<span class="muted">${o.can_resend ? ' / 100 封' : ' 封'}</span></p>
          ${o.can_resend ? `<div class="meter"><span style="width:${Math.min(100, o.sent_24h)}%"></span></div><p class="hint">Resend 免费额度每天 100 封，所有账号共用。</p>` : ''}
        </section>
      </div>`;
    $$('[data-goto]', el).forEach((a) => (a.onclick = () => openPage('admin/' + a.dataset.goto)));
  },

  async users(el) {
    const { items, domains, default_quota_mb: defQuota = 0 } = await api('/admin/users');
    const domain = domains[0] || '';
    $('#pgActions').innerHTML = `${searchBox('userQ', '搜索账号')}<button id="batchUsers">批量创建</button><button class="primary" id="newUser">${icon('plus')}新建账号</button>`;
    const n = (f) => items.filter(f).length;
    el.innerHTML = `${filterBar([['all', '全部', items.length], ['ok', '正常', n((u) => !u.disabled)], ['off', '已停用', n((u) => u.disabled)], ['admin', '管理员', n((u) => u.is_admin)]],
      [['1:desc', '按最近登录'], ['2:desc', '按用量'], ['4:desc', '按收信'], ['5:desc', '按发信'], ['3:asc', '按名称']])}
      <div class="blk"><div class="table-wrap"><table class="tbl"><thead><tr><th>账号</th><th>状态</th><th>转发到</th><th class="num sortable" data-sort="4:desc">收件数</th><th class="num sortable" data-sort="5:desc">发件数</th><th class="sortable" data-sort="2:desc">用量</th><th class="sortable" data-sort="1:desc">最近登录</th><th class="op">操作</th><th class="acts" aria-label="更多操作"></th></tr></thead><tbody id="userRows">
      ${items.map((u) => `<tr data-row data-q="${esc((u.address + ' ' + u.name + ' ' + (u.aliases || '')).toLowerCase())}" data-st="${u.disabled ? 'off' : 'ok'}${u.is_admin ? ' admin' : ''}" data-s1="${u.last_login || 0}" data-s2="${u.used || 0}" data-s3="${esc(u.name || u.address)}" data-s4="${u.recv || 0}" data-s5="${u.sent || 0}">
        <td><div class="who-cell">${avatar(u.name, u.address)}<div><div><strong>${esc(u.name || u.address.split('@')[0])}</strong> ${u.is_admin ? badge('accent', '管理员') : ''}</div>
          <div class="muted sm">${esc(u.address)}${u.aliases ? ` · 别名 ${esc(u.aliases)}` : ''}</div></div></div></td>
        <td>${u.disabled ? badge('neutral', '已停用') : badge('ok', '正常')}${u.ar_on ? '<div class="muted sm">自动回复中</div>' : ''}</td>
        <td>${u.fwd_to ? `${esc(u.fwd_to)}<div class="muted sm">${!state.me.fwd_on ? '转发服务未开启' : u.fwd_mode === 'send' ? '经发信服务' : verifyBadge(u.fwd_verify)}</div>` : '<span class="muted">—</span>'}</td>
        <td class="num">${u.recv || 0}</td>
        <td class="num">${u.sent || 0}${u.send_limit ? `<div class="muted sm">每天上限 ${u.send_limit}</div>` : ''}</td>
        <td>${fmtSize(u.used)}${u.quota_mb ? ` / ${u.quota_mb} MB` : ''}</td>
        <td>${ago(u.last_login)}</td>
        ${rowCols(`<button class="lnk" data-uedit="${u.id}">编辑</button>`, [
          ['重设密码', 'key', `data-upw="${u.id}"`],
          ['在所有设备退出', 'logout', `data-uout="${u.id}"`],
          u.address === state.me.address ? null : ['删除账号', 'trash', `data-udel="${u.id}"`, true],
        ])}</tr>`).join('')}</tbody></table></div>${tblFoot(items.length, '个账号')}</div>`;
    const reload = () => ADMIN.users(el);
    wireList($('#userRows'), { searchEl: $('#userQ'), sortEl: $('#sortSel', el), pageSize: 50 });
    // 「发信服务已启用」与「发信设置」页一致:以 Resend 是否配置为准
    const userFields = (u = {}, sendReady = !!state.me.can_resend) => `
      ${u.id ? '' : `<label>地址<div class="addr-input"><input name="local" required autocomplete="off" autocapitalize="off" spellcheck="false"><span class="suffix">@${esc(domain)}</span></div></label>`}
      <label>显示名称<input name="name" value="${esc(u.name || '')}" maxlength="80"></label>
      ${u.id ? '' : '<label>密码<input name="password" type="password" minlength="10" required autocomplete="new-password" placeholder="至少 10 位"></label>'}
      <label>存储上限（MB，0 为不限）<input name="quota_mb" type="number" min="0" value="${u.id ? u.quota_mb || 0 : defQuota}"></label>
      ${swField({ name: 'limit_on', title: '发信限额', on: sendReady && u.send_limit > 0, off: !sendReady,
        desc: sendReady ? '限制每天可发送的邮件数量，默认不限' : '需先在「管理中心 → 发信设置」启用发信服务',
        body: `<label>每天发信上限（封）<input name="send_limit" type="number" min="1" value="${u.send_limit || 100}" data-req></label>` })}
      ${sendReady ? '' : `<input type="hidden" name="send_limit_keep" value="${u.send_limit || 0}">`}
      ${swField({ name: 'fwd_on', title: '转发', on: !!u.fwd_to, off: !state.me.fwd_on,
        desc: state.me.fwd_on ? '替该账号设置转发，适合不登录的账号（如 info@）。账号本人也可在「设置 → 转发设置」中修改' : '需先在「管理中心 → 转发服务」开启',
        body: `<label>转发到<input name="fwd_to" type="email" value="${esc(u.fwd_to || '')}" placeholder="例如 someone@gmail.com" data-req></label>
          ${fwdModeField(u.fwd_mode)}` })}
      <label class="check"><input type="checkbox" name="is_admin" ${u.is_admin ? 'checked' : ''}> 管理员</label>
      ${u.id ? `<label class="check"><input type="checkbox" name="disabled" ${u.disabled ? 'checked' : ''}> 停用这个账号（不能登录，发来的信会被退回）</label>` : ''}`;
    const wireFwdSw = () => $$('#editBody .sw-field').forEach((w) => {
      const cb = $('[data-sw]', w), body = $('.sw-body', w);
      const sync = () => { body.classList.toggle('hidden', !cb.checked); $$('[data-req]', body).forEach((i) => (i.required = cb.checked)); };
      sync();
      cb.onchange = () => { sync(); if (cb.checked) $('input[data-req]', body)?.focus(); };
    });
    const fwdOf = (f, sendReady = !!state.me.can_resend) => ({
      // 转发服务关闭时不改原有的转发设置
      ...(!state.me.fwd_on ? {} : f.get('fwd_on') === 'on' ? { fwd_to: f.get('fwd_to'), fwd_mode: f.get('fwd_mode') || 'cf' } : { fwd_to: '', fwd_mode: 'cf' }),
      // 发信未启用时开关不可用,保留原值
      send_limit: sendReady ? (f.get('limit_on') === 'on' ? Number(f.get('send_limit')) : 0) : Number(f.get('send_limit_keep') || 0),
    });
    $('#newUser').onclick = () => { editDialog('新建账号', userFields(), async (f) => {
      await api('/admin/users', { method: 'POST', json: {
        address: `${String(f.get('local')).trim().toLowerCase()}@${domain}`, name: f.get('name'), password: f.get('password'),
        is_admin: f.get('is_admin') === 'on', quota_mb: Number(f.get('quota_mb')), ...fwdOf(f),
      } });
      toast('已创建'); reload();
    }, '创建'); wireFwdSw(); };
    $$('[data-uedit]', el).forEach((b) => (b.onclick = () => {
      const u = items.find((x) => String(x.id) === b.dataset.uedit);
      editDialog(`编辑 ${u.address}`, userFields(u), async (f) => {
        await api(`/admin/users/${u.id}`, { method: 'PATCH', json: {
          name: f.get('name'), quota_mb: Number(f.get('quota_mb')), ...fwdOf(f),
          is_admin: f.get('is_admin') === 'on', disabled: f.get('disabled') === 'on',
        } });
        toast('已保存'); reload();
      });
      wireFwdSw();
    }));
    $$('[data-upw]', el).forEach((b) => (b.onclick = () => {
      const u = items.find((x) => String(x.id) === b.dataset.upw);
      editDialog(`重设 ${u.address} 的密码`, `<label>新密码
        <div class="addr-input"><input name="password" minlength="10" required autocomplete="new-password" value="${genPassword()}"><button type="button" class="icon-btn" data-gen title="换一个">${icon('dice')}</button></div></label>`, async (f) => {
        await api(`/admin/users/${u.id}/password`, { method: 'POST', json: { password: f.get('password') } });
        copyText(f.get('password')); toast('密码已重设并复制到剪贴板');
      }, '重设');
      $('[data-gen]').onclick = () => { $('#editForm').password.value = genPassword(); };
    }));
    $$('[data-uout]', el).forEach((b) => (b.onclick = async () => {
      if (!confirm('确认让该账号在所有设备上退出登录？')) return;
      try { await api(`/admin/users/${b.dataset.uout}/logout`, { method: 'POST' }); toast(b.dataset.uout === String(state.me.id) ? '已退出' : '已让它退出登录'); } catch (x) { toast(x.message, 'err'); }
    }));
    $$('[data-udel]', el).forEach((b) => (b.onclick = async () => {
      const u = items.find((x) => String(x.id) === b.dataset.udel);
      if (!confirm(`确认删除账号 ${u.address}？其别名与临时地址将一并删除，已收邮件保留，管理员仍可查看。`)) return;
      try { await api(`/admin/users/${u.id}`, { method: 'DELETE' }); toast('已删除'); reload(); } catch (x) { toast(x.message, 'err'); }
    }));
    $('#batchUsers').onclick = () => batchDialog(domain, reload);
  },

  async addresses(el) {
    const [{ items }, { items: users }] = await Promise.all([api('/admin/addresses'), api('/admin/users')]);
    const domain = (state.me.domains || [])[0] || '';
    $('#pgActions').innerHTML = `${searchBox('addrQ', '搜索地址或备注')}<button class="primary" id="newAddr">${icon('plus')}新建</button>`;
    const n = (f) => items.filter(f).length;
    el.innerHTML = `${filterBar([['all', '全部', items.length], ['alias', '别名', n((a) => a.kind !== 'group')], ['group', '群组', n((a) => a.kind === 'group')], ['off', '已停用', n((a) => !a.enabled)]],
      [['1:desc', '按收到数量'], ['2:asc', '按地址']])}
      <div class="blk">${items.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>地址</th><th>类型</th><th>送到</th><th class="num">收到</th><th>状态</th><th class="op">操作</th><th class="acts" aria-label="更多操作"></th></tr></thead><tbody id="addrRows">
      ${items.map((a) => `<tr data-q="${esc((a.address + ' ' + (a.note || '') + ' ' + (a.kind === 'group' ? a.members.join(' ') : a.owner)).toLowerCase())}" data-st="${a.kind === 'group' ? 'group' : 'alias'}${a.enabled ? '' : ' off'}" data-s1="${a.hits}" data-s2="${esc(a.address)}">
        <td><div class="addr-cell"><strong>${esc(a.address)}</strong><button class="icon-btn xs" data-copy="${esc(a.address)}" title="复制">${icon('copy')}</button></div>${a.note ? `<div class="muted sm">${esc(a.note)}</div>` : ''}</td>
        <td>${a.kind === 'group' ? badge('accent', '群组') : badge('neutral', '别名')}</td>
        <td>${(a.kind === 'group' ? a.members : [a.owner]).map(esc).join('、')}</td>
        <td class="num">${a.hits}<div class="muted sm">${a.last_at ? fmtDate(a.last_at) : ''}</div></td>
        <td>${a.enabled ? badge('ok', '使用中') : badge('neutral', '已停用')}</td>
        ${rowCols(`<button class="lnk" data-aedit="${esc(a.address)}">编辑</button>`, [
          [a.enabled ? '停用' : '启用', 'power', `data-atoggle="${esc(a.address)}" data-on="${a.enabled}"`],
          ['删除', 'trash', `data-adel="${esc(a.address)}"`, true],
        ])}</tr>`).join('')}</tbody></table></div>${tblFoot(items.length, '个')}` : `<div class="empty small">${icon('at')}<p>暂无别名或群组</p></div>`}</div>`;
    wireList($('#addrRows'), { searchEl: $('#addrQ'), sortEl: $('#sortSel', el) });
    const reload = () => ADMIN.addresses(el);
    const userOpts = (sel) => users.map((u) => `<option value="${esc(u.address)}" ${u.address === sel ? 'selected' : ''}>${esc(u.address)}${u.name ? ' · ' + esc(u.name) : ''}</option>`).join('');
    $$('[data-copy]', el).forEach((b) => (b.onclick = () => copyText(b.dataset.copy)));
    $('#newAddr').onclick = () => {
      editDialog('新建别名或群组', `
        <div class="seg"><label><input type="radio" name="kind" value="alias" checked><span>别名</span></label><label><input type="radio" name="kind" value="group"><span>群组</span></label></div>
        <label>地址<div class="addr-input"><input name="local" required autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="例如 sales"><span class="suffix">@${esc(domain)}</span></div></label>
        <label data-k="alias">属于哪个账号<select name="owner">${userOpts()}</select></label>
        <label data-k="group" class="hidden">成员（每行一个）<textarea name="members" rows="4" placeholder="alice@${esc(domain)}&#10;bob@${esc(domain)}"></textarea></label>
        <label>备注<input name="note" maxlength="100"></label>`, async (f) => {
        const kind = f.get('kind');
        await api('/admin/addresses', { method: 'POST', json: { kind, local: f.get('local'), owner: f.get('owner'), members: f.get('members'), note: f.get('note') } });
        toast('已创建'); state.me = await api('/me'); reload();
      }, '创建');
      $$('#editBody [name=kind]').forEach((r) => (r.onchange = () => $$('#editBody [data-k]').forEach((x) => x.classList.toggle('hidden', x.dataset.k !== r.value))));
    };
    $$('[data-aedit]', el).forEach((b) => (b.onclick = () => {
      const a = items.find((x) => x.address === b.dataset.aedit);
      editDialog(`编辑 ${a.address}`, `${a.kind === 'group'
        ? `<label>成员（每行一个）<textarea name="members" rows="5">${esc(a.members.join('\n'))}</textarea></label>`
        : `<label>属于哪个账号<select name="owner">${userOpts(a.owner)}</select></label>`}
        <label>备注<input name="note" value="${esc(a.note)}" maxlength="100"></label>`, async (f) => {
        const j = { note: f.get('note') };
        if (a.kind === 'group') j.members = f.get('members'); else j.owner = f.get('owner');
        await api(`/admin/addresses/${encodeURIComponent(a.address)}`, { method: 'PATCH', json: j });
        toast('已保存'); reload();
      });
    }));
    $$('[data-atoggle]', el).forEach((b) => (b.onclick = async () => {
      try { await api(`/admin/addresses/${encodeURIComponent(b.dataset.atoggle)}`, { method: 'PATCH', json: { enabled: b.dataset.on !== '1' } }); reload(); } catch (x) { toast(x.message, 'err'); }
    }));
    $$('[data-adel]', el).forEach((b) => (b.onclick = async () => {
      if (!confirm(`删除 ${b.dataset.adel}?`)) return;
      try { await api(`/admin/addresses/${encodeURIComponent(b.dataset.adel)}`, { method: 'DELETE' }); reload(); } catch (x) { toast(x.message, 'err'); }
    }));
  },

  async receive(el) {
    const [r, route] = await Promise.all([api('/admin/receive'), api('/admin/routing')]);
    const anyOn = route.catch_all_on !== false;
    el.innerHTML = `<div class="narrow-col">
      ${togglePanel({ id: 'anyPanel', title: '任意前缀收信', on: anyOn, body: '',
        desc: anyOn ? `未创建的 *@${esc(route.domain || '')} 地址均可收信，投递至 ${esc(route.catch_all || state.me.address)}` : '已关闭，仅已创建的临时地址可收信' })}
      ${togglePanel({ id: 'codePanel', tag: 'form', title: '验证码识别', on: r.code_on,
        desc: '在邮件列表和通知推送中直接显示验证码', body: `
        <label class="check"><input type="checkbox" name="code_ai" ${r.code_ai ? 'checked' : ''} ${r.ai ? '' : 'disabled'}> AI 辅助识别</label>
        <p class="hint">${r.ai ? '常规格式识别不到时，交给 Cloudflare Workers AI 识别，使用免费额度。' : '需要在 Worker 中绑定 Workers AI（变量名 AI）。'}</p>
        <div class="actions"><button class="primary" type="submit">保存</button></div>` })}
      ${togglePanel({ id: 'blockPanel', tag: 'form', title: '拒收名单', on: !!r.block_from,
        desc: '来自以下地址或域名的邮件将被退回', body: `
        <label>地址或域名<textarea name="block_from" rows="6" placeholder="spam@example.com&#10;example.net">${esc(r.block_from)}</textarea></label>
        <p class="hint">每行一个。填域名时同时拒收其子域名。</p>
        <div class="actions"><button class="primary" type="submit">保存</button></div>` })}
    </div>`;
    const save = async (j) => { try { const x = await api('/admin/receive', { method: 'POST', json: j }); toast(x.note); ADMIN.receive(el); return true; } catch (x) { toast(x.message, 'err'); return false; } };
    const anyCb = $('#anyPanel [data-toggle]');
    anyCb.onchange = async () => {
      const on = anyCb.checked;
      if (!on && !confirm('关闭后，发往未创建地址的邮件将被退回。确认关闭？')) { anyCb.checked = true; return; }
      try { await api('/admin/routing', { method: 'POST', json: { catch_all_on: on } }); toast(on ? '已开启任意前缀收信' : '已关闭任意前缀收信'); ADMIN.receive(el); }
      catch (x) { toast(x.message, 'err'); anyCb.checked = !on; }
    };
    const code = $('#codePanel'), block = $('#blockPanel');
    code.onsubmit = (e) => { e.preventDefault(); save({ code_on: true, code_ai: code.code_ai.checked }); };
    wireToggle(code, { active: r.code_on, off: async () => (confirm('关闭后将不再识别验证码。确认关闭？') ? save({ code_on: false, code_ai: false }) : false) });
    block.onsubmit = (e) => { e.preventDefault(); save({ block_from: block.block_from.value }); };
    wireToggle(block, { active: !!r.block_from, off: async () => (confirm('关闭后将清空拒收名单。确认关闭？') ? save({ block_from: '' }) : false) });
  },

  async notify(el) {
    const r = await api('/admin/telegram');
    el.innerHTML = `<div class="narrow-col">
      <section class="panel">
        <h2>Telegram 机器人</h2>
        ${r.bot ? `<p class="status-line">${badge('ok', '已启用')}<span class="muted">@${esc(r.bot)} · 已绑定 ${r.bound} 个账号</span></p>
          <div class="hidden" id="tgChangeBox">${tgBotForm(r)}</div>
          <div class="actions"><button type="button" id="tgChange">更换 Token</button><button type="button" class="danger" id="tgClear">停用机器人</button></div>`
        : `<p class="hint">配置后，每个账号可在「设置 → 通知」中绑定自己的 Telegram。</p>${tgBotForm(r)}`}
      </section>
    </div>`;
    wireTgBot(() => ADMIN.notify(el));
  },

  async brand(el) {
    const b = await api('/brand');
    el.innerHTML = `<div class="narrow-col">
      <form class="panel" id="brandName">
        <h2>系统名称</h2>
        <label>名称
          <input name="name" value="${esc(b.name)}" maxlength="40" placeholder="OneMail"></label>
        <div class="actions"><button class="primary" type="submit">保存</button></div>
      </form>
      <section class="panel">
        <h2>Logo</h2>
        <div class="logo-edit">
          <span class="logo logo-lg ${b.logo ? 'has-img' : ''}">${b.logo ? `<img src="${esc(b.logo)}" alt="">` : DEFAULT_LOGO}</span>
          <div class="stack">
            <p class="hint">正方形 PNG / SVG，不超过 512KB</p>
            <div class="tools">
              <label class="file-btn bordered">${icon('upload')}上传图片<input type="file" id="logoFile" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" hidden></label>
              ${b.logo ? '<button type="button" id="logoDel">恢复默认</button>' : ''}
            </div>
          </div>
        </div>
      </section>
    </div>`;
    const refresh = async () => { applyBrand(await api('/brand')); await ADMIN.brand(el); };
    $('#brandName').onsubmit = async (e) => {
      e.preventDefault();
      try { await api('/admin/brand', { method: 'POST', json: { name: e.target.name.value.trim() } }); toast('已保存'); await refresh(); } catch (x) { toast(x.message, 'err'); }
    };
    $('#logoFile').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const fd = new FormData(); fd.append('logo', f);
      try {
        const r = await fetch('/api/admin/brand/logo', { method: 'POST', body: fd, headers: { 'X-Mail': '1' } });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || '上传失败');
        toast('Logo 已更新'); await refresh();
      } catch (x) { toast(x.message, 'err'); }
    };
    if ($('#logoDel')) $('#logoDel').onclick = async () => {
      try { await api('/admin/brand/logo', { method: 'DELETE' }); toast('已恢复默认 Logo'); await refresh(); } catch (x) { toast(x.message, 'err'); }
    };
  },

  async storage(el) {
    const r = await api('/admin/storage');
    const FREE = 10 * 1024 ** 3; // Cloudflare R2 免费额度
    const pct = Math.min(100, (r.used / FREE) * 100);
    const gb = (n) => (n / 1024 ** 3).toFixed(n < 1024 ** 3 ? 2 : 1) + ' GB';
    const dayField = (name, v, def) => `<label>保留天数<input name="${name}" type="number" min="1" max="3650" value="${v || def}" required></label>`;
    el.innerHTML = `
      <section class="panel">
        <h2>全站存储用量</h2>
        <div><p class="big">${fmtSize(r.used)}<span class="muted"> / 免费额度 10 GB</span></p>
        <div class="meter"><span style="width:${Math.max(pct, r.used ? 0.5 : 0)}%"></span></div></div>
        <p class="hint">共 ${r.messages} 封邮件。免费额度 10 GB，超出部分按 $0.015 / GB / 月计费。${pct >= 80 ? `已用 ${pct.toFixed(0)}%，建议开启保留期限。` : ''}</p>
      </section>
      ${togglePanel({ id: 'retTemp', tag: 'form', title: '临时邮箱邮件保留期限', on: r.temp_days > 0,
        desc: '开启后，临时邮箱收到的邮件超过保留天数自动删除，已加星标的邮件保留', body: `
        ${dayField('days', r.temp_days, 30)}
        <p class="hint">每天自动执行一次，删除后无法恢复。</p>
        <div class="actions"><button class="primary" type="submit">保存</button></div>` })}
      ${togglePanel({ id: 'retAll', tag: 'form', title: '全部邮件保留期限', on: r.all_days > 0,
        desc: '开启后，所有邮件（含已发送）超过保留天数自动删除，已加星标的邮件和草稿保留', body: `
        ${dayField('days', r.all_days, 365)}
        <p class="hint">每天自动执行一次，删除后无法恢复。</p>
        <div class="actions"><button class="primary" type="submit">保存</button></div>` })}
      ${togglePanel({ id: 'defQuota', tag: 'form', title: '新账号默认存储上限', on: r.default_quota_mb > 0,
        desc: '开启后，新建账号时自动填入该上限，不影响已有账号', body: `
        <label>存储上限（MB）<input name="mb" type="number" min="1" value="${r.default_quota_mb || 1024}" required></label>
        <p class="hint">1024 MB = 1 GB。邮箱已满时新邮件将被拒收。</p>
        <div class="actions"><button class="primary" type="submit">保存</button></div>` })}`;
    const save = async (j) => { try { const x = await api('/admin/storage', { method: 'POST', json: j }); toast(x.note); ADMIN.storage(el); return true; } catch (x) { toast(x.message, 'err'); return false; } };
    const bind = (id, key, field, active, confirmText) => {
      const f = $('#' + id);
      f.onsubmit = (e) => { e.preventDefault(); save({ [key]: Number(f[field].value) }); };
      wireToggle(f, { active, off: async () => (confirm(confirmText) ? save({ [key]: 0 }) : false) });
    };
    bind('retTemp', 'temp_days', 'days', r.temp_days > 0, '关闭后临时邮箱的邮件将不再自动删除。确认关闭？');
    bind('retAll', 'all_days', 'days', r.all_days > 0, '关闭后邮件将不再按期限自动删除。确认关闭？');
    bind('defQuota', 'default_quota_mb', 'mb', r.default_quota_mb > 0, '关闭后新建账号默认不限存储。确认关闭？');
  },

  async send(el) {
    const r = await api('/admin/send');
    // 开关 = Resend 是否启用;只有 Cloudflare 自带发信时算未启用
    const on = r.source === 'settings' || r.source === 'secret';
    const domain = esc((state.me.domains || [])[0] || '');
    const desc = r.source === 'cloudflare'
      ? '启用后通过 Resend 发送和回复邮件。未启用时使用 Cloudflare Email Sending（需 Workers 付费计划）'
      : '启用后通过 Resend 发送和回复邮件';
    const status = r.source === 'secret'
      ? `<p class="status-line">${badge('ok', '已启用')}<span class="muted">API Key（…${esc(r.tail)}）由 Worker Secret 提供，此处不可修改</span></p>`
      : r.source === 'settings' ? `<p class="status-line">${badge('ok', '已启用')}<span class="muted">当前 API Key …${esc(r.tail)}</span></p>` : '';
    el.innerHTML = `<div class="narrow-col">${togglePanel({ id: 'sendPanel', tag: 'form', title: '发信（Resend）', on, locked: r.source === 'secret', desc, body: `
      ${status}
      ${r.source === 'secret' ? '' : `<label>API Key<input name="key" type="password" autocomplete="off" required
        placeholder="${r.source === 'settings' ? '如需更换，输入新的 API Key' : '以 re_ 开头'}"></label>
      <p class="hint">在 <a href="https://resend.com/domains" target="_blank" rel="noopener">Resend</a> 中添加并验证域名 <code>${domain}</code>，再创建 Sending access 权限的 API Key 填入上方。</p>
      <div class="actions"><button class="primary" type="submit">保存</button></div>`}` })}</div>`;
    const save = async (key) => {
      try { const x = await api('/admin/send', { method: 'POST', json: { key } }); toast(x.note); state.me = await api('/me'); ADMIN.send(el); } catch (x) { toast(x.message, 'err'); }
    };
    $('#sendPanel').onsubmit = (e) => { e.preventDefault(); const k = e.target.key?.value.trim(); if (k) save(k); };
    wireToggle($('#sendPanel'), { active: r.source === 'settings', off: async () => {
      if (!confirm('停用后将无法通过 Resend 发信。确认停用？')) return false;
      await save(''); return true;
    } });
  },

  // 转发服务(可选):开启时填 Cloudflare API Token,之后转发地址自动提交验证
  async forward(el) {
    const r = await api('/admin/forwarding');
    const status = r.on ? `<p class="status-line">${badge('ok', '已开启')}<span class="muted">Cloudflare 账户：${esc(r.account || '—')} · API Token …${esc(r.tail)}</span></p>` : '';
    el.innerHTML = `<div class="narrow-col">${togglePanel({ id: 'fwdSvc', tag: 'form', title: '转发服务', on: r.on,
      desc: '开启后，各账号可在「设置 → 转发设置」中将邮件转发到外部邮箱', body: `
      ${status}
      <label>Cloudflare API Token<input name="token" type="password" autocomplete="off" ${r.on ? '' : 'required'}
        placeholder="${r.on ? '如需更换，输入新的 API Token' : '粘贴 API Token'}"></label>
      <ol class="steps">
        <li>打开 Cloudflare <a href="https://dash.cloudflare.com/profile/api-tokens" target="_blank" rel="noopener">API 令牌</a>，点击「创建令牌 → 从头开始 → 从 Account 策略开始」</li>
        <li>勾选两项权限：「电子邮件路由地址 → 编辑」和「帐户设置 → 读取」</li>
        <li>创建后复制令牌，粘贴到上方并保存</li>
      </ol>
      <p class="hint">转发地址保存后会自动提交到 Cloudflare，对方点击验证邮件即可生效。</p>
      <div class="actions"><button class="primary" type="submit">保存</button></div>` })}</div>`;
    const f = $('#fwdSvc');
    f.onsubmit = async (e) => {
      e.preventDefault();
      const token = f.token.value.trim();
      if (!token) return;
      const b = $('button[type=submit]', f); b.disabled = true; b.textContent = '正在验证…';
      try { const x = await api('/admin/forwarding', { method: 'POST', json: { token } }); toast(x.note); state.me = await api('/me'); ADMIN.forward(el); }
      catch (x) { toast(x.message, 'err'); b.disabled = false; b.textContent = '保存'; }
    };
    wireToggle(f, { active: r.on, off: async () => {
      if (!confirm(r.users ? `关闭后 ${r.users} 个账号的转发将暂停。确认关闭？` : '确认关闭转发服务？')) return false;
      try { const x = await api('/admin/forwarding', { method: 'POST', json: { on: false } }); toast(x.note); state.me = await api('/me'); ADMIN.forward(el); return true; }
      catch (x) { toast(x.message, 'err'); return false; }
    } });
  },

  // IMAP 服务(可选):网关部署在管理员自己的服务器上，这里填网关地址、拿密钥、测试连接
  async imap(el) {
    const r = await api('/admin/imap');
    if (!r.released) {
      // 网关未发布:整块置灰,开关不可操作
      el.innerHTML = `<div class="narrow-col"><section class="panel tpanel unavailable" id="imapPanel">
        <div class="t-head"><div class="t-title"><h2>IMAP 服务${badge('neutral', '即将推出')}</h2>
          <p class="hint">为 Foxmail、Outlook 等邮件客户端提供 IMAP 收信。功能开发中，暂未开放</p></div>
          <label class="switch" title="暂未开放"><input type="checkbox" disabled><span class="track"></span></label></div>
      </section></div>`;
      return;
    }
    const seen = r.seen && r.seen.at;
    const online = seen && Date.now() - r.seen.at < 15 * 60 * 1000;
    const status = !r.on ? '' : online
      ? `<p class="status-line">${badge('ok', '网关在线')}<span class="muted">最近连接 ${fmtDate(r.seen.at, true)}${r.seen.version ? ` · 版本 ${esc(r.seen.version)}` : ''}</span></p>`
      : `<p class="status-line">${badge(seen ? 'warn' : 'neutral', seen ? '网关离线' : '尚未连接')}<span class="muted">${seen ? `最近连接 ${fmtDate(r.seen.at, true)}` : '网关启动后会自动连接，状态在此显示'}</span></p>`;
    const env = `ONEMAIL_URL=${location.origin}\nIMAP_HOST=${r.host}\nGATEWAY_KEY=${r.key}`;
    const domain = esc((state.me.domains || [])[0] || 'example.com');
    el.innerHTML = `<div class="narrow-col">${togglePanel({ id: 'imapPanel', tag: 'form', title: 'IMAP 服务（可选）', on: r.on,
      desc: '为 Foxmail、Outlook 等客户端提供 IMAP 收信，需在自有服务器上部署网关', body: `
      ${status}
      <label>网关地址<input name="host" value="${esc(r.host || `imap.${(state.me.domains || [])[0] || 'example.com'}`)}" placeholder="imap.${domain}" required autocomplete="off"></label>
      ${r.on ? `<div class="field"><span class="field-title">网关配置</span>
        <div class="addr-cell"><code class="env-block">${esc(env).replace(/\n/g, '<br>')}</code><button class="icon-btn xs" type="button" id="imapCopy" title="复制">${icon('copy')}</button></div>
        <span class="muted sm">填入网关的 .env 文件。密钥泄露时可<button type="button" class="lnk" id="imapRotate">重新生成密钥</button></span></div>
      <ol class="steps">
        <li>在有公网 IP 的服务器上部署 IMAP 网关（预览版，部署文档即将发布）</li>
        <li>添加 DNS 记录：<code>${esc(r.host.split(':')[0])}</code> 指向服务器 IP（A 记录，不开启代理）</li>
        <li>将上方配置填入网关的 .env 并启动，然后点击「测试连接」</li>
      </ol>` : `<p class="hint">保存后生成网关密钥。没有服务器时无需启用，客户端可通过「转发设置」收信。</p>`}
      <div class="actions"><button class="primary" type="submit">保存</button>${r.on ? '<button type="button" id="imapTest">测试连接</button>' : ''}</div>` })}</div>`;
    const save = async (j) => {
      try { const x = await api('/admin/imap', { method: 'POST', json: j }); toast(x.note); state.me = await api('/me'); ADMIN.imap(el); } catch (x) { toast(x.message, 'err'); }
    };
    $('#imapPanel').onsubmit = (e) => { e.preventDefault(); save({ host: e.target.host.value.trim() }); };
    if ($('#imapCopy')) $('#imapCopy').onclick = async () => { try { await navigator.clipboard.writeText(env); toast('已复制网关配置'); } catch { toast('复制失败，请手动选择复制', 'err'); } };
    if ($('#imapRotate')) $('#imapRotate').onclick = () => {
      if (confirm('重新生成后旧密钥立即失效，需同步更新网关配置并重启网关。确认重新生成？')) save({ host: $('#imapPanel').host.value.trim(), rotate: true });
    };
    if ($('#imapTest')) $('#imapTest').onclick = async () => {
      const b = $('#imapTest');
      b.disabled = true; b.textContent = '测试中…';
      try {
        const x = await api('/admin/imap/test', { method: 'POST', json: { host: $('#imapPanel').host.value.trim() } });
        toast(x.ok ? '连接成功，网关运行正常' : x.detail);
      } catch (x) { toast(x.message, 'err'); }
      b.disabled = false; b.textContent = '测试连接';
    };
    wireToggle($('#imapPanel'), { active: r.on, off: async () => {
      if (!confirm('停用后客户端将无法通过 IMAP 收信，网关密钥同时失效。确认停用？')) return false;
      await save({ on: false }); return true;
    } });
  },

  async logs(el, type = 'mail', q = '') {
    const { items } = await api(`/admin/logs?type=${type}&q=${encodeURIComponent(q)}`);
    const cols = type === 'login' ? ['时间', '结果', '账号', 'IP', '详情'] : ['时间', '结果', type === 'send' ? '发件人' : '发件人', type === 'send' ? '收件人' : '收件地址', '详情'];
    if (!$('#logQ')) $('#pgActions').innerHTML = searchBox('logQ', '按地址搜索');
    el.innerHTML = `<div class="blk fbar">${[['mail', '收信'], ['send', '发信'], ['login', '登录']].map(([k, t]) => `<button type="button" class="ltype fchip ${k === type ? 'on' : ''}" data-lt="${k}">${t}</button>`).join('')}</div>
      <div class="blk">${items.length ? `<div class="table-wrap"><table class="tbl"><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>
      ${items.map((x) => { const k = LOG_KINDS[x.kind] || ['neutral', x.kind]; return `<tr>
        <td class="nowrap">${fmtDate(x.at, true)}</td><td>${badge(k[0], k[1])}</td><td>${esc(x.actor)}</td>
        <td>${esc(type === 'login' ? x.ip : x.target)}</td><td class="detail">${esc(x.detail)}</td></tr>`; }).join('')}
      </tbody></table></div>${tblFoot(items.length, '条')}` : `<div class="empty small">${icon('history')}<p>暂无记录</p></div>`}</div>`;
    $$('[data-lt]', el).forEach((b) => (b.onclick = () => ADMIN.logs(el, b.dataset.lt, $('#logQ').value.trim())));
    let t; $('#logQ').oninput = (e) => { clearTimeout(t); t = setTimeout(() => ADMIN.logs(el, type, e.target.value.trim()), 400); };
  },
};

// ---------- 批量创建账号 ----------
function genPassword() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  return [...crypto.getRandomValues(new Uint32Array(14))].map((n) => abc[n % abc.length]).join('');
}
function batchDialog(domain, reload) {
  let results = [];
  editDialog('批量创建账号', `
    <label>每行一个账号，格式：用户名,密码,显示名称（密码留空则自动生成）
    <textarea name="lines" rows="7" placeholder="alice&#10;bob,MyPassword123,Bob Li&#10;carol,,Carol"></textarea></label>
    <p class="muted sm" id="batchMsg"></p>
    <div class="table-wrap hidden" id="batchWrap"><table class="tbl mini"><thead><tr><th>地址</th><th>密码</th><th>结果</th></tr></thead><tbody id="batchRows"></tbody></table></div>
    <button type="button" class="hidden" id="batchCsv">下载结果 CSV</button>`, async (f, form) => {
    const rows = String(f.get('lines')).split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const [u, pw, ...name] = l.split(/[,，\t]/).map((x) => x.trim());
      return { address: `${u.toLowerCase().replace(/@.*$/, '')}@${domain}`, password: pw || genPassword(), name: name.join(' ') };
    });
    if (!rows.length) throw new Error('请至少写一行');
    if (rows.length > 500) throw new Error('一次最多 500 个');
    $('#batchWrap').classList.remove('hidden'); $('#batchRows').innerHTML = ''; results = [];
    let ok = 0;
    for (const [i, r] of rows.entries()) {
      $('#batchMsg').textContent = `正在创建 ${i + 1}/${rows.length}…`;
      if (r.password.length < 10) r.result = '密码不到 10 位';
      else { try { await api('/admin/users', { method: 'POST', json: r }); r.result = '成功'; ok++; } catch (x) { r.result = x.message; } }
      results.push(r);
      $('#batchRows').insertAdjacentHTML('beforeend', `<tr><td>${esc(r.address)}</td><td><code>${r.result === '成功' ? esc(r.password) : ''}</code></td><td>${esc(r.result)}</td></tr>`);
    }
    $('#batchMsg').textContent = `完成：成功 ${ok} 个，失败 ${rows.length - ok} 个。密码只显示这一次，请下载保存。`;
    $('#batchCsv').classList.toggle('hidden', !ok);
    form.lines.value = '';
    reload();
    throw new Error(''); // 保持弹窗打开，方便下载结果
  }, '开始创建');
  $('#batchCsv').onclick = () => {
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = '﻿' + ['地址', '密码', '显示名称', '结果'].map(t).join(',') + '\n' + results.map((r) => [r.address, r.result === '成功' ? r.password : '', r.name, t(r.result)].map(q).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `mail-accounts-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
}

export { ADMIN, ADMIN_TABS, LOG_KINDS, batchDialog, genPassword, pageAdmin };
