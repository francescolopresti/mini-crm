import * as api from './backend.js';
import { S, COLLS } from './state.js';
import { h, icon, btn, toast, dialog } from './ui.js';
import { authScreen, verifyScreen, onboardingScreen, setPendingInvite, pendingInvite } from './auth.js';
import * as V from './views.js';
import { settings, watchSettings, stopSettings } from './settings.js';
import { isApp } from './files.js';

const root = document.getElementById('app');
const NAV = [['oggi', 'Oggi', 'today'], ['contatti', 'Contatti', 'contacts'], ['potenziali', 'Potenziali', 'leads'], ['trattative', 'Trattative', 'deals'], ['preventivi', 'Preventivi', 'quotes'], ['followup', 'Follow-up', 'tasks'], ['vendite', 'Vendite', 'sales'], ['impostazioni', 'Impostazioni', 'settings']];
const BOTTOM = ['oggi', 'contatti', 'trattative', 'followup'];
const VIEWS = { oggi: V.today, contatti: id => (id ? V.contact(id) : V.contacts()), potenziali: V.leads, trattative: V.deals, preventivi: id => (id ? V.quote(id) : V.quotes()), followup: V.tasks, vendite: V.sales, impostazioni: () => settings({ redraw: render, logout, stopAll }) };
let subs = [], main, side, bottom, pill, lastRoute = '', queued = false, leaving = false;

const route = () => { const [, a = '', b = ''] = location.hash.split('/'); return [VIEWS[a] ? a : 'oggi', b]; };

// ---------- Disegno ----------
function shell() {
  main = h('main', { id: 'main', tabindex: '-1' });
  pill = h('span.sync');
  side = h('nav.side', { 'aria-label': 'Menu' });
  bottom = h('nav.bottom', { 'aria-label': 'Menu' });
  root.replaceChildren(h('div.shell', null, h('aside', null, h('div.brand', null, h('img', { src: 'icons/logo.svg', alt: '', width: 28, height: 28 }), h('strong', null, S.company?.name || 'Mini CRM')), side, pill), main, bottom));
}
function drawNav(cur) {
  const a = ([k, l, i]) => h('a', { href: '#/' + k, 'aria-current': k === cur ? 'page' : undefined }, icon(i), h('span', null, l));
  side.replaceChildren(...NAV.map(a));
  const rest = NAV.filter(n => !BOTTOM.includes(n[0]));
  bottom.replaceChildren(...BOTTOM.map(k => a(NAV.find(n => n[0] === k))), h('button', { type: 'button', 'aria-current': BOTTOM.includes(cur) ? undefined : 'page', onclick: () => { const d = dialog('Altro', h('div.sheet-nav', null, rest.map(a))); d.addEventListener('click', e => e.target.closest('a') && d.close()); } }, icon('more'), h('span', null, 'Altro')));
  root.querySelector('.brand strong').textContent = S.company?.name || 'Mini CRM';
  pill.textContent = !navigator.onLine ? 'Senza rete' : S.sync.pending ? 'Salvataggio…' : 'Sincronizzato';
  pill.className = 'sync ' + (!navigator.onLine ? 'off' : S.sync.pending ? 'busy' : '');
}
function render() {
  if (!S.cid || !main) return;
  const [v, id] = route(), key = v + '/' + id, same = key === lastRoute;
  if (!S.ready) { main.replaceChildren(h('p.loading', null, 'Carico i dati…')); drawNav(v); return; }
  const act = document.activeElement, fid = same && main.contains(act) && act.id, pos = fid && act.selectionStart;
  const keep = same ? [...main.querySelectorAll('[data-keep]')].map(e => e.scrollLeft) : [];
  if (!same) { stopSettings(); if (v === 'impostazioni') watchSettings(render); }
  lastRoute = key;
  main.replaceChildren(...[VIEWS[v](id)].flat(Infinity).filter(Boolean));
  drawNav(v);
  main.querySelectorAll('[data-keep]').forEach((e, i) => { if (keep[i]) e.scrollLeft = keep[i]; });
  if (fid) { const e = document.getElementById(fid); e?.focus({ preventScroll: true }); try { e?.setSelectionRange(pos, pos); } catch { /* campo senza selezione */ } }
  if (!same) { scrollTo(0, 0); document.title = `${NAV.find(n => n[0] === v)[1]} · Mini CRM`; }
}
const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; render(); }); setTimeout(() => { if (queued) { queued = false; render(); } }, 250); } };
V.setRedraw(render);

// ---------- Sessione ----------
function stopAll() { subs.forEach(f => f()); subs = []; stopSettings(); }
async function logout() { leaving = true; stopAll(); document.querySelectorAll('dialog').forEach(d => d.close()); S.cid = null; try { await api.signOut(); } finally { location.replace(location.pathname + location.search); } }

function open(cid) {
  stopAll();
  Object.assign(S, { cid, ready: false, company: null, members: [], contacts: [], deals: [], quotes: [], tasks: [], sales: [] });
  const wait = new Set([...COLLS, 'company']);
  const got = k => { wait.delete(k); if (!wait.size) S.ready = true; later(); };
  const lost = e => { if (leaving || S.cid !== cid || e.code !== 'permission-denied') { if (e.code !== 'permission-denied') toast(api.errorText(e), true); return; } stopAll(); S.cid = null; main = null; document.querySelectorAll('dialog').forEach(d => d.close()); toast('Non hai più accesso a questa azienda.', true); onboardingScreen(root, S.user, open, logout); };
  shell(); render();
  subs = [api.watchCompany(cid, c => { if (c) { S.company = c; got('company'); } }, lost), api.watchSync(cid, s => { S.sync = s; later(); }), ...COLLS.map(k => api.watch(cid, k, r => { S[k] = r; got(k); }, lost))];
}
async function enter(user) {
  S.user = user;
  if (!user.verified) return verifyScreen(root, user, enter, logout);
  root.replaceChildren(h('p.loading', null, 'Un momento…'));
  try { const cid = await api.myCompanyId(); if (cid) open(cid); else onboardingScreen(root, user, open, logout); }
  catch (e) { root.replaceChildren(h('main.auth', null, h('section.auth-card', null, h('h1', null, 'Non riesco a caricare i dati'), h('p.lead', null, api.errorText(e)), btn('Riprova', () => enter(user), { kind: 'primary' }), btn('Esci', logout)))); }
}

// Uscita automatica: 30 minuti di inattività sui dispositivi condivisi, 30 giorni su quelli personali.
const SEEN = 'minicrm:seen';
let wrote = 0;
const limit = () => (api.isTrusted() ? 30 * 864e5 : 30 * 6e4);
const idle = () => { const t = Number(localStorage.getItem(SEEN)); return t && Date.now() - t > limit(); };
const seen = () => { if (Date.now() - wrote > 15000 && !idle()) { wrote = Date.now(); localStorage.setItem(SEEN, String(wrote)); } };
for (const e of ['pointerdown', 'keydown', 'scroll']) addEventListener(e, seen, { passive: true, capture: true });
const checkIdle = () => { if (S.user && !leaving && idle()) { localStorage.removeItem(SEEN); logout(); } };
setInterval(checkIdle, 30000);
document.addEventListener('visibilitychange', () => !document.hidden && checkIdle());

// ---------- Avvio ----------
if (window.top !== window.self) root.textContent = 'Mini CRM non può essere aperto dentro un’altra pagina.';
else {
  const inv = location.hash.match(/^#\/invito\/([A-Za-z0-9]{8,40})$/);
  if (inv) { setPendingInvite(inv[1]); history.replaceState(null, '', location.pathname + location.search); }
  addEventListener('hashchange', render);
  addEventListener('online', later); addEventListener('offline', later);
  let first = true;
  api.onUser(u => {
    if (leaving) return;
    if (first && u && idle()) { first = false; localStorage.removeItem(SEEN); return logout(); }
    first = false;
    if (!u) { if (S.user) return location.reload(); return authScreen(root); }
    if (S.user?.uid === u.uid && S.cid) return;
    localStorage.setItem(SEEN, String(Date.now()));
    enter(u);
  });
  if ('serviceWorker' in navigator && !isApp()) navigator.serviceWorker.register('sw.js').catch(() => {});
}
