import * as api from './backend.js';
import * as m from './model.js';
import { S, isAdmin, isOwner, me, contactName, COLLS, canWrite } from './state.js';
import { h, btn, iconBtn, form, formDialog, confirmBox, toast, chip } from './ui.js';
import { saveText, isApp } from './files.js';
import { checkNewPassword } from './auth.js';

const run = async (fn, ok) => { try { await fn(); if (ok) toast(ok); return true; } catch (e) { toast(api.errorText(e), true); return false; } };
const WEB = 'https://francescolopresti.github.io/mini-crm/';
const live = { invites: [], log: [] };
let offs = [], onLive = () => {};
export function watchSettings(redraw) {
  stopSettings(); onLive = redraw;
  if (!isAdmin()) return;
  offs = [api.watch(S.cid, 'invites', r => { live.invites = r; onLive(); }, () => {}), api.watchLog(S.cid, r => { live.log = r; onLive(); }, () => {})];
}
export function stopSettings() { offs.forEach(f => f()); offs = []; live.invites = []; live.log = []; }

const panel = (title, ...b) => h('section.panel', null, h('h2', null, title), b);
const inviteText = email => `Ti invito nel CRM di ${S.company.name}. Registrati con ${email} da qui: ${WEB}#/invito/${S.cid} (nell’app Android usa il codice ${S.cid}). L’invito scade tra 7 giorni.`;

function shareInvite(email) {
  const txt = inviteText(email);
  const d = formDialog('Invito pronto', { submit: 'Copia messaggio', fields: [{ node: h('p.lead', null, 'Manda questo messaggio al collega. Funziona solo con la sua email.') }, { k: 't', label: 'Messaggio', type: 'textarea', rows: 6 }], values: { t: txt },
    onSubmit: async v => { try { await navigator.clipboard.writeText(v.t); toast('Copiato'); } catch { return 'Copia non riuscita: seleziona il testo a mano.'; } } });
  return d;
}
const inviteForm = () => formDialog('Invita un collega', { submit: 'Crea invito', values: { role: 'editor' }, fields: [{ k: 'email', label: 'Email del collega', type: 'email', required: true }, { k: 'role', label: 'Ruolo', type: 'select', options: m.ROLES, hint: 'L’operatore modifica i dati ma non elimina né gestisce i colleghi.' }],
  onSubmit: async v => {
    const email = v.email.toLowerCase();
    if (!m.emailOk(email)) return 'Indirizzo email non valido.';
    if (S.members.some(x => x.email === email)) return 'È già tra i colleghi.';
    try { await api.invite(S.cid, S.company.name, email, v.role); } catch (e) { return api.errorText(e); }
    setTimeout(() => shareInvite(email));
  } });

function passwordForm() {
  formDialog('Cambia password', { submit: 'Cambia password', fields: [{ k: 'old', label: 'Password attuale', type: 'password', required: true, autocomplete: 'current-password' }, { k: 'p', label: 'Nuova password', type: 'password', required: true, autocomplete: 'new-password', hint: `Almeno ${m.MIN_PASSWORD} caratteri, con maiuscole, minuscole e numeri.` }, { k: 'p2', label: 'Ripeti la nuova password', type: 'password', required: true, autocomplete: 'new-password' }],
    onSubmit: async v => { const bad = await checkNewPassword(v.p, v.p2, S.user.email); if (bad) return bad; try { await api.reauth(v.old); await api.changePassword(v.p); toast('Password cambiata. Gli altri dispositivi dovranno rientrare.'); } catch (e) { return api.errorText(e); } } });
}
function deleteForm(stopAll) {
  const owner = isOwner();
  formDialog('Elimina account', { submit: owner ? 'Elimina account e azienda' : 'Elimina account', fields: [{ node: h('p.lead', null, owner ? `Sei il titolare: verranno eliminati per sempre anche ${S.company.name} e tutti i suoi dati, per tutti i colleghi. Scarica prima un backup.` : 'Il tuo accesso verrà eliminato per sempre. I dati dell’azienda restano ai colleghi.') }, { k: 'word', label: 'Scrivi ELIMINA per confermare', required: true, max: 10 }, { k: 'p', label: 'Password', type: 'password', required: true, autocomplete: 'current-password' }],
    onSubmit: async v => { if (v.word !== 'ELIMINA') return 'Scrivi ELIMINA in maiuscolo.'; try { await api.reauth(v.p); } catch (e) { return api.errorText(e); } try { const cid = S.cid; stopAll(); await api.deleteAccount(cid, owner); location.replace(location.pathname); } catch (e) { return api.errorText(e) + ' Ricarica la pagina e riprova.'; } } });
}
function importCsv() {
  const inp = h('input', { type: 'file', accept: '.csv,text/csv,text/plain' });
  inp.addEventListener('change', async () => {
    const f = inp.files[0]; if (!f) return;
    if (f.size > 3e6) return toast('File troppo grande: massimo 3 MB.', true);
    const buf = await f.arrayBuffer();
    let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1252').decode(buf); }
    let list = []; try { list = m.contactsFromCsv(m.parseCsv(text)); } catch { /* file illeggibile */ }
    const known = new Set(S.contacts.map(c => c.email.toLowerCase()).filter(Boolean));
    const fresh = list.filter(c => { const e = c.email.toLowerCase(); if (!e) return true; if (known.has(e)) return false; known.add(e); return true; }).slice(0, 3000);
    if (!fresh.length) return toast(list.length ? 'Tutti questi contatti sono già presenti.' : 'Nessun contatto riconosciuto. Serve una riga di intestazione, ad esempio: Nome, Email, Telefono.', true);
    if (await confirmBox('Importa contatti', `${fresh.length} contatti da importare${list.length > fresh.length ? `, ${list.length - fresh.length} saltati (già presenti o oltre il massimo di 3.000)` : ''}. Il primo è “${fresh[0].name}”.`, 'Importa', { danger: false })) await run(() => api.importContacts(S.cid, fresh, n => toast(`Importati ${n} di ${fresh.length}`)), 'Importazione completata');
  });
  inp.click();
}
const exportContacts = async () => { await saveText('contatti.csv', m.toCsv([['Nome', 'Azienda', 'Ruolo', 'Email', 'Telefono', 'Indirizzo', 'P. IVA', 'Stato', 'Origine', 'Note'], ...S.contacts.map(c => [c.name, c.company, c.role, c.email, c.phone, c.address, c.vat, m.CONTACT_STATUS[c.status], c.source, c.notes])]), 'text/csv;charset=utf-8'); api.logEvent(S.cid, 'esportazione', 'contacts', '', `${S.contacts.length} contatti`).catch(() => {}); };
const backup = async () => { const out = { esportato: new Date().toISOString(), azienda: S.company }; for (const c of COLLS) out[c] = S[c]; await saveText(`mini-crm-backup-${m.iso()}.json`, JSON.stringify(out, (k, v) => (v && typeof v.toDate === 'function' ? v.toDate().toISOString() : v), 1), 'application/json'); api.logEvent(S.cid, 'esportazione', 'backup', '', 'Backup completo').catch(() => {}); };

const ENT = { contacts: 'contatto', deals: 'trattativa', quotes: 'preventivo', tasks: 'follow-up', sales: 'vendita' };
export function settings({ redraw, logout, stopAll }) {
  const admin = isAdmin(), c = S.company;
  return [h('div.page-head', null, h('h1', null, 'Impostazioni')), h('div.cols.even', null,
    h('div', null,
      admin && panel('Azienda', h('p.quiet', null, 'Questi dati compaiono in testa ai preventivi in PDF.'), h('dl.info', null, [['Nome', c.name], ['P. IVA', c.vat], ['Indirizzo', c.address], ['Email', c.email], ['Telefono', c.phone]].flatMap(([a, b]) => [h('dt', null, a), h('dd', null, b || 'Da completare')])),
        btn('Modifica dati', () => formDialog('Dati dell’azienda', { values: c, fields: [{ k: 'name', label: 'Nome', required: true, max: 160 }, { k: 'vat', label: 'P. IVA', max: 32, half: true }, { k: 'phone', label: 'Telefono', max: 40, half: true }, { k: 'email', label: 'Email', type: 'email', max: 254 }, { k: 'address', label: 'Indirizzo', max: 300 }, { k: 'quotePrefix', label: 'Prefisso dei preventivi', max: 10 }, { k: 'terms', label: 'Condizioni in fondo ai preventivi', type: 'textarea', max: 2000 }], onSubmit: async v => { try { await api.updateCompany(S.cid, v); toast('Dati salvati'); } catch (e) { return api.errorText(e); } } }), { ic: 'edit' })),
      panel('Colleghi', h('div.rows', null, S.members.map(x => h('div.row', null, h('span.row-main', null, h('strong', null, x.name + (x.id === S.user.uid ? ' (tu)' : '')), h('small', null, x.email)),
        x.id === c.ownerId ? chip('Titolare', 'cliente') : admin && x.id !== S.user.uid ? h('select.mover', { 'aria-label': 'Ruolo di ' + x.name, value: x.role, onchange: e => run(() => api.setRole(S.cid, x, e.target.value), 'Ruolo aggiornato').then(ok => ok || redraw()) }, Object.entries(m.ROLES).map(([k, l]) => h('option', { value: k }, l))) : chip(m.ROLES[x.role]),
        admin && x.id !== S.user.uid && x.id !== c.ownerId && iconBtn('trash', 'Rimuovi ' + x.name, async () => (await confirmBox('Rimuovere il collega?', `${x.name} perderà subito l’accesso. I dati che ha inserito restano.`, 'Rimuovi')) && run(() => api.removeMember(S.cid, x), 'Collega rimosso'))))),
        admin && live.invites.map(i => h('div.row', null, h('button.row-main', { type: 'button', onclick: () => shareInvite(i.id) }, h('strong', null, i.id), h('small', null, `${m.ROLES[i.role]} · invito ${i.expiresAt.toMillis() < Date.now() ? 'scaduto' : 'in attesa'}`)), iconBtn('trash', 'Revoca invito', () => run(() => api.revokeInvite(S.cid, i.id), 'Invito revocato')))),
        admin && btn('Invita un collega', inviteForm, { ic: 'plus' })),
      admin && panel('Registro attività', h('p.quiet', null, 'Le ultime 100 operazioni. Nessuno può modificarle.'), h('ul.log', null, live.log.map(l => h('li', null, h('span', null, `${l.name}: ${l.action}${ENT[l.entity] ? ' ' + ENT[l.entity] : ''}`, l.label && h('b', null, ' ' + l.label)), h('time', null, l.at?.toDate().toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))))))),
    h('div', null,
      panel('Il tuo account', h('dl.info', null, h('dt', null, 'Nome'), h('dd', null, S.user.name), h('dt', null, 'Email'), h('dd', null, S.user.email), h('dt', null, 'Ruolo'), h('dd', null, m.ROLES[me()?.role]), h('dt', null, 'Dispositivo'), h('dd', null, api.isTrusted() ? 'Personale, resti connesso' : 'Condiviso, uscita dopo 30 minuti di inattività')),
        h('div.actions', null, btn('Cambia password', passwordForm), btn('Esci', logout, { ic: 'out' }))),
      panel('Dati', h('div.actions.stack', null, canWrite() && btn('Importa contatti da CSV', importCsv, { ic: 'up' }), btn('Esporta contatti in CSV', exportContacts, { ic: 'down' }), admin && btn('Scarica backup completo', backup, { ic: 'down' }))),
      !isApp() && panel('App Android', h('p.quiet', null, 'Stesso account e stessi dati, sempre sincronizzati.'), h('a.btn', { href: 'https://github.com/francescolopresti/mini-crm/releases/latest/download/Mini-CRM.apk', rel: 'noopener noreferrer' }, 'Scarica APK')),
      panel('Zona pericolosa', btn('Elimina account', () => deleteForm(stopAll), { kind: 'danger', ic: 'trash' }))))];
}
