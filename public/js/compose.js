// OneMail · 写信、草稿
import { t } from './i18n.js';
import { $, $$, api, esc, fmtAddr, fmtDate, state, toast } from './core.js';
import { loadList } from './list.js';
import { head } from './ui.js';

// ---------- 写信 ----------
const dlg = $('#composeDlg'), cf = $('#composeForm');
$$('[data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()));
$('#composeBtn').onclick = () => openCompose('new');
cf.files.onchange = () => { $('#fileNames').textContent = [...cf.files.files].map((f) => f.name).join(', '); };

function quote(m) {
  const head = `\n\n\n${t(`在 ${fmtDate(m.date, true)},${fmtAddr({ name: m.from_name, address: m.from_addr })} 写道:`)}\n`;
  let t = m.text;
  if (!t && m.html) { const d = document.createElement('div'); d.innerHTML = m.html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ''); t = d.innerText; }
  return head + (t || '').split('\n').map((l) => '> ' + l).join('\n');
}

function openCompose(kind, m) {
  cf.reset(); $('#fileNames').textContent = ''; $('#sendErr').textContent = '';
  cf.reply_to_id.value = ''; cf.draft_id.value = '';
  const myBox = state.box || state.me.address;
  // 发件人：自己的地址、别名、临时地址；回复发到别名或临时地址的信时默认用那个地址
  const domains = state.me.domains || [];
  const gotAt = m && m.folder !== 'sent' && m.envelope_to && domains.includes(m.envelope_to.split('@')[1])
    && (state.me.is_admin || state.me.from.includes(m.envelope_to)) ? m.envelope_to : null;
  const draftFrom = kind === 'draft' && m.draft ? m.draft.from : null;
  const own = state.me.is_admin ? myBox : state.me.address;
  const fromOpts = [...new Set([draftFrom, gotAt, own, ...state.me.from].filter(Boolean))];
  $('#fromRow').classList.toggle('hidden', fromOpts.length < 2);
  $('#fromSel').innerHTML = fromOpts.map((a) => `<option>${esc(a)}</option>`).join('');
  $('#fromSel').value = draftFrom || (kind === 'forward' ? own : gotAt || own);
  $('#composeTitle').textContent = { new: '写信', reply: '回复', replyall: '全部回复', forward: '转发', draft: '编辑草稿' }[kind];
  const sig = state.me.signature ? '\n\n' + state.me.signature : '';
  if (kind === 'draft') {
    cf.to.value = m.to.map((a) => a.address).join(', ');
    cf.cc.value = m.cc.map((a) => a.address).join(', ');
    cf.bcc.value = ((m.draft && m.draft.bcc) || []).map((a) => a.address).join(', ');
    cf.subject.value = m.subject || '';
    cf.text.value = m.text || '';
    cf.reply_to_id.value = (m.draft && m.draft.reply_to_id) || '';
    cf.draft_id.value = m.id;
  } else if (m) {
    const subj = m.subject || '';
    if (kind === 'forward') {
      cf.subject.value = /^(fwd?|转发)\s*[:：]/i.test(subj) ? subj : 'Fwd: ' + subj;
      cf.text.value = sig + `\n\n---------- ${t('转发的邮件')} ----------\n` +
        `${t('发件人')}: ${fmtAddr({ name: m.from_name, address: m.from_addr })}\n${t('日期')}: ${fmtDate(m.date, true)}\n${t('主题')}: ${subj}\n${t('收件人')}: ${m.to.map(fmtAddr).join(', ')}\n` +
        quote(m).replace(/^\n+[^\n]*\n/, '\n');
      if (m.attachments.length) $('#fileNames').textContent = '(原信附件不会自动带上)';
    } else {
      cf.subject.value = /^(re|回复)\s*[:：]/i.test(subj) ? subj : 'Re: ' + subj;
      const back = m.folder === 'sent' ? m.to.map((a) => a.address) : [m.reply_to || m.from_addr];
      cf.to.value = back.join(', ');
      if (kind === 'replyall') {
        const mine = new Set([state.me.address, myBox, ...state.me.from]);
        cf.cc.value = [...m.to, ...m.cc].map((a) => a.address).filter((a) => !mine.has(a) && !back.includes(a)).join(', ');
      }
      cf.text.value = sig + quote(m);
      cf.reply_to_id.value = m.id;
    }
  } else {
    cf.text.value = sig;
  }
  dlg.showModal();
  (cf.to.value ? cf.text : cf.to).focus();
  if (cf.to.value) cf.text.setSelectionRange(0, 0);
}

async function openDraft(id) {
  try { openCompose('draft', await api(`/messages/${id}`)); } catch (x) { toast(x.message, 'err'); }
}

$('#draftBtn').onclick = async () => {
  try {
    const r = await fetch('/api/drafts', { method: 'POST', body: new FormData(cf), headers: { 'X-Mail': '1' } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || '保存失败');
    cf.draft_id.value = j.id;
    toast(cf.files.files.length ? '草稿已保存（附件不会存进草稿）' : '草稿已保存');
    if (state.folder === 'drafts') loadList();
  } catch (x) { $('#sendErr').textContent = x.message; }
};

cf.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#sendBtn'); btn.disabled = true; btn.lastElementChild.textContent = '发送中…'; $('#sendErr').textContent = '';
  try {
    const fd = new FormData(cf);
    const r = await fetch('/api/send', { method: 'POST', body: fd, headers: { 'X-Mail': '1' } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `发送失败 (${r.status})`);
    const miss = j.failed && j.failed.length;
    dlg.close(); toast(miss ? `已发送，以下地址未送达：${j.failed.join(', ')}` : '已发送', miss ? 'err' : undefined);
    if (state.folder === 'sent' || state.folder === 'drafts') loadList();
  } catch (x) { $('#sendErr').textContent = x.message; }
  finally { btn.disabled = false; btn.lastElementChild.textContent = '发送'; }
});

export { cf, dlg, openCompose, openDraft, quote };
