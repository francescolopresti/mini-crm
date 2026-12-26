import * as m from './model.js';
import { S, put, find, contactName, memberName, canWrite, isAdmin } from './state.js';
import { h, icon, btn, iconBtn, chip, empty, toast } from './ui.js';
import { editContact, editDeal, editTask, editSale, editQuote, moveDeal, toggleTask, setQuoteStatus } from './forms.js';
import { saveFile, saveText } from './files.js';
import { errorText } from './backend.js';

const F = { contacts: { q: '', status: '' }, quotes: { q: '', status: '' }, tasks: 'aperti', sales: { year: '' }, closed: false };
let redraw = () => {};
export const setRedraw = f => { redraw = f; };
const page = (title, actions, ...body) => [h('div.page-head', null, h('h1', null, title), h('div.actions', null, actions)), body];
const add = (label, fn, props) => canWrite() && btn(label, fn, { kind: 'primary', ic: 'plus', ...props });
const has = (q, ...f) => f.join(' ').toLowerCase().includes(q.trim().toLowerCase());
const search = (st, ph) => h('label.search', null, icon('search'), h('input', { id: 'search', type: 'search', placeholder: ph, 'aria-label': ph, value: st.q, oninput: e => { st.q = e.target.value; redraw(); } }));
const tabs = (opts, cur, set) => h('div.tabs', { role: 'group', 'data-keep': 'tabs' }, Object.entries(opts).map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(k === cur), onclick: () => { set(k); redraw(); } }, l)));
const rowLink = (href, ...kids) => h('a.row', { href }, kids);
const byDate = k => (a, b) => (b[k] || '').localeCompare(a[k] || '');
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);

function reach(c) {
  const wa = m.waNumber(c.phone || '');
  return h('div.reach', null,
    c.phone && h('a.icon-btn', { href: 'tel:' + c.phone.replace(/[^\d+]/g, ''), 'aria-label': 'Chiama', title: 'Chiama' }, icon('phone')),
    wa.length > 7 && h('a.icon-btn', { href: 'https://wa.me/' + wa, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'WhatsApp', title: 'WhatsApp' }, icon('chat')),
    c.email && h('a.icon-btn', { href: 'mailto:' + encodeURIComponent(c.email).replace('%40', '@'), 'aria-label': 'Email', title: 'Email' }, icon('mail')));
}
function taskRow(t, showContact = true) {
  const late = !t.done && t.due && t.due < m.iso();
  const c = find('contacts', t.contactId);
  return h('div.row.task', { class: t.done ? 'done' : '' },
    h('button.tick', { type: 'button', 'aria-label': t.done ? 'Riapri' : 'Segna come fatto', 'aria-pressed': String(t.done), disabled: !canWrite(), onclick: () => toggleTask(t) }, t.done && icon('check')),
    h('button.row-main', { type: 'button', onclick: () => canWrite() && editTask(t) }, h('strong', null, t.title), h('small', null, [m.TASK_TYPES[t.type], showContact && c?.name, S.members.length > 1 && memberName(t.assignee)].filter(Boolean).join(' · '))),
    h('span.when', { class: late ? 'late' : '' }, m.dayLabel(t.due), t.time && ' ' + t.time), showContact && c && reach(c));
}
const contactRow = c => rowLink('#/contatti/' + c.id, h('span.row-main', null, h('strong', null, c.name), h('small', null, [c.company, c.role, c.email || c.phone].filter(Boolean).join(' · ') || 'Nessun recapito')), chip(m.CONTACT_STATUS[c.status], c.status));
const dealRow = d => h('button.row', { type: 'button', onclick: () => canWrite() && editDeal(d) }, h('span.row-main', null, h('strong', null, d.title), h('small', null, contactName(d.contactId))), chip(m.STAGES[d.stage].label, d.stage), h('b.amt', null, m.money(d.value)));
const quoteRow = q => rowLink('#/preventivi/' + q.id, h('span.row-main', null, h('strong', null, q.number), h('small', null, [contactName(q.contactId), q.title, m.dateFull(q.date)].filter(Boolean).join(' · '))), quoteChip(q), h('b.amt', null, m.money(m.quoteTotals(q).total)));
const saleRow = s => h('button.row', { type: 'button', onclick: () => canWrite() && editSale(s) }, h('span.row-main', null, h('strong', null, s.description), h('small', null, `${contactName(s.contactId)} · ${m.dateFull(s.date)}`)), chip(s.paid ? 'Incassata' : 'Da incassare', s.paid ? 'cliente' : 'lead'), h('b.amt', null, m.money(s.amount)));
const expired = q => q.status === 'inviato' && q.validUntil && q.validUntil < m.iso();
const quoteChip = q => (expired(q) ? chip('Scaduto', 'late') : chip(m.QUOTE_STATUS[q.status], q.status));
const section = (title, link, ...body) => h('section.panel', null, h('div.panel-head', null, h('h2', null, title), link), body);

// ---------- Oggi ----------
export function today() {
  const t = m.iso(), mine = S.tasks.filter(x => !x.done).sort((a, b) => (a.due + (a.time || '99')).localeCompare(b.due + (b.time || '99')));
  const now = mine.filter(x => x.due <= t), next = mine.filter(x => x.due > t && x.due <= m.addDays(t, 7));
  const open = S.deals.filter(m.isOpen), stuck = m.dealsWithoutNextStep(S.deals, S.tasks);
  const months = m.monthlySales(S.sales, t), top = Math.max(...months.map(x => x.total), 1), cur = months.at(-1);
  const waiting = S.quotes.filter(q => q.status === 'inviato'), due = S.sales.filter(s => !s.paid);
  const date = new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  const stat = (href, label, value, note) => h('a.stat', { href }, h('span', null, label), h('b', null, value), h('small', null, note));
  if (!S.contacts.length) return page('Oggi', null, empty('Si parte dai contatti', 'Aggiungi il primo cliente a mano oppure importa la tua rubrica da un file CSV, dalle impostazioni.', canWrite() && h('div.actions', null, btn('Nuovo contatto', () => editContact(), { kind: 'primary', ic: 'plus' }), h('a.btn', { href: '#/impostazioni' }, 'Importa CSV'))));
  return page('Oggi', add('Follow-up', () => editTask()),
    h('p.date', null, date[0].toUpperCase() + date.slice(1)),
    h('div.cols', null,
      h('div', null,
        section(now.length ? `Da fare (${now.length})` : 'Da fare', h('a', { href: '#/followup' }, 'Tutti'), now.length ? h('div.rows', null, now.map(x => taskRow(x))) : h('p.quiet', null, 'Niente in scadenza. Buon momento per sentire un potenziale cliente.')),
        next.length > 0 && section('Prossimi 7 giorni', null, h('div.rows', null, next.slice(0, 6).map(x => taskRow(x)))),
        stuck.length > 0 && section('Trattative senza prossimo passo', null, h('div.rows', null, stuck.slice(0, 5).map(d => h('div.row', null, h('a.row-main', { href: '#/contatti/' + d.contactId }, h('strong', null, d.title), h('small', null, `${contactName(d.contactId)} · ${m.money(d.value)}`)), canWrite() && btn('Pianifica', () => editTask(null, { contactId: d.contactId, dealId: d.id }))))))),
      h('div', null,
        h('div.stats', null,
          stat('#/trattative', 'Trattative aperte', m.moneyShort(sum(open, d => d.value)), `${open.length} in corso, ${m.moneyShort(sum(open, d => d.value * d.probability / 100))} probabili`),
          stat('#/preventivi', 'Preventivi in attesa', String(waiting.length), m.moneyShort(sum(waiting, q => m.quoteTotals(q).net))),
          stat('#/vendite', 'Da incassare', m.moneyShort(sum(due, s => s.amount)), due.length === 1 ? '1 vendita' : `${due.length} vendite`)),
        section('Vendite', h('b', null, m.moneyShort(cur.total) + ' questo mese'),
          h('div.bars', { role: 'img', 'aria-label': months.map(x => `${x.label}: ${m.moneyShort(x.total)}`).join(', ') }, months.map(x => h('div.bar', { class: x === cur ? 'cur' : '' }, h('span', null, x.total ? m.moneyShort(x.total) : ''), h('i', { vars: { '--h': (x.total / top * 100).toFixed(1) + '%' } }), h('em', null, x.label))))))));
}

// ---------- Contatti ----------
export function contacts() {
  const st = F.contacts;
  const list = S.contacts.filter(c => (!st.status || c.status === st.status) && has(st.q, c.name, c.company, c.email, c.phone, c.vat)).sort((a, b) => a.name.localeCompare(b.name, 'it'));
  return page('Contatti', add('Contatto', () => editContact(null, { status: 'cliente' })),
    h('div.filters', null, search(st, 'Cerca nome, azienda, email'), tabs({ '': `Tutti (${S.contacts.length})`, cliente: 'Clienti', lead: 'Potenziali', perso: 'Non interessati' }, st.status, v => { st.status = v; })),
    list.length ? h('div.rows.panel', null, list.slice(0, 200).map(contactRow), list.length > 200 && h('p.quiet', null, `Altri ${list.length - 200}: affina la ricerca.`)) : empty(S.contacts.length ? 'Nessun risultato' : 'Nessun contatto', S.contacts.length ? 'Prova con un’altra parola o togli il filtro.' : 'Aggiungi il primo oppure importa un CSV dalle impostazioni.'));
}
export function contact(id) {
  const c = find('contacts', id);
  if (!c) return page('Contatto', null, empty('Contatto non trovato', 'Potrebbe essere stato eliminato.', h('a.btn', { href: '#/contatti' }, 'Torna ai contatti')));
  const of = k => S[k].filter(x => x.contactId === id);
  const tasks = of('tasks').sort((a, b) => a.done - b.done || (a.done ? b.due.localeCompare(a.due) : a.due.localeCompare(b.due))), deals = of('deals'), quotes = of('quotes').sort(byDate('date')), sales = of('sales').sort(byDate('date'));
  const info = [['Azienda', c.company], ['Ruolo', c.role], ['Telefono', c.phone], ['Email', c.email], ['Indirizzo', c.address], ['P. IVA / C.F.', c.vat], ['Origine', c.source], ['Comunicazioni', c.marketing ? 'Consenso dato' : 'Nessun consenso']].filter(x => x[1]);
  const plus = fn => canWrite() && iconBtn('plus', 'Aggiungi', fn);
  const part = (title, arr, row, fn, none) => section(title, plus(fn), arr.length ? h('div.rows', null, arr.map(row)) : h('p.quiet', null, none));
  return [h('a.back', { href: '#/contatti' }, icon('back'), 'Contatti'),
    page(c.name, [reach(c), canWrite() && btn('Modifica', () => editContact(c), { ic: 'edit' })],
      h('div.cols.even', null,
        h('div', null, part('Follow-up', tasks, t => taskRow(t, false), () => editTask(null, { contactId: id }), 'Nessun follow-up programmato.'), part('Trattative', deals, dealRow, () => editDeal(null, { contactId: id }), 'Nessuna trattativa.'),
          part('Preventivi', quotes, quoteRow, () => editQuote(null, { contactId: id }), 'Nessun preventivo.'), part('Vendite', sales, saleRow, () => editSale(null, { contactId: id }), 'Nessuna vendita.')),
        h('div', null, h('section.panel', null, h('div.panel-head', null, h('h2', null, 'Scheda'), chip(m.CONTACT_STATUS[c.status], c.status)), h('dl.info', null, info.flatMap(([a, b]) => [h('dt', null, a), h('dd', null, b)])), c.notes && h('p.notes', null, c.notes)))))];
}

// ---------- Bacheche: potenziali clienti e trattative ----------
function board(cols, card, onDrop) {
  return h('div.board', { 'data-keep': 'board' }, cols.map(col => {
    const el = h('section.col', { class: col.k, ondragover: e => { if (canWrite()) { e.preventDefault(); el.classList.add('over'); } }, ondragleave: e => { if (!el.contains(e.relatedTarget)) el.classList.remove('over'); }, ondrop: e => { e.preventDefault(); el.classList.remove('over'); onDrop(e.dataTransfer.getData('text/plain'), col.k); } },
      h('header', null, h('h2', null, col.label), h('span', null, String(col.items.length)), col.note && h('b', null, col.note)),
      h('div.cards', null, col.items.map(x => card(x))));
    return el;
  }));
}
const drag = id => (canWrite() && matchMedia('(pointer:fine)').matches ? { draggable: 'true', ondragstart: e => { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; } } : {});
const mover = (value, options, fn) => canWrite() && h('select.mover', { 'aria-label': 'Sposta in', value, onchange: e => { const v = e.target.value; e.target.value = value; fn(v); } }, Object.entries(options).map(([k, l]) => h('option', { value: k }, l)));

export function leads() {
  const list = S.contacts.filter(c => c.status === 'lead');
  const move = (id, k) => { const c = find('contacts', id); if (c && c.leadStage !== k) put('contacts', id, { leadStage: k }, `${c.name}: ${m.LEAD_STAGES[k]}`, 'cambio fase'); };
  return page('Potenziali clienti', add('Potenziale', () => editContact(null, { status: 'lead' })),
    list.length ? board(Object.entries(m.LEAD_STAGES).map(([k, label]) => ({ k, label, items: list.filter(c => c.leadStage === k) })),
      c => h('article.card', drag(c.id), h('a', { href: '#/contatti/' + c.id }, h('strong', null, c.name), h('small', null, c.company || c.source || c.email || c.phone)), h('div.card-foot', null, mover(c.leadStage, m.LEAD_STAGES, k => move(c.id, k)), reach(c)),
        canWrite() && c.leadStage === 'qualificato' && btn('Apri trattativa', () => editDeal(null, { contactId: c.id }))), move)
      : empty('Nessun potenziale cliente', 'Chi ti ha scritto o chiamato ma non ha ancora comprato finisce qui.'));
}
export function deals() {
  const t = m.iso(), labels = Object.fromEntries(Object.entries(m.STAGES).map(([k, v]) => [k, v.label]));
  const keys = F.closed ? Object.keys(m.STAGES) : m.OPEN_STAGES;
  const move = (id, k) => { const d = find('deals', id); if (d) moveDeal(d, k); };
  const card = d => {
    const nx = S.tasks.filter(x => !x.done && x.dealId === d.id).sort((a, b) => a.due.localeCompare(b.due))[0];
    return h('article.card', drag(d.id), h('button', { type: 'button', onclick: () => canWrite() && editDeal(d) }, h('strong', null, d.title), h('small', null, contactName(d.contactId)), h('b', null, m.money(d.value))),
      m.isOpen(d) && h('p', { class: nx ? (nx.due < t ? 'late' : '') : 'warn' }, nx ? `${m.dayLabel(nx.due)}: ${nx.title}` : 'Nessun prossimo passo'), d.stage === 'persa' && d.lostReason && h('p', null, d.lostReason),
      h('div.card-foot', null, mover(d.stage, labels, k => move(d.id, k)), canWrite() && m.isOpen(d) && h('div.reach', null, iconBtn('tasks', 'Nuovo follow-up', () => editTask(null, { contactId: d.contactId, dealId: d.id })), iconBtn('quotes', 'Nuovo preventivo', () => editQuote(null, { contactId: d.contactId, dealId: d.id, title: d.title })))));
  };
  const cols = keys.map(k => { const items = S.deals.filter(d => d.stage === k).sort((a, b) => (m.isOpen(a) ? b.value - a.value : (b.closedOn || '').localeCompare(a.closedOn || ''))); return { k, label: labels[k], items, note: items.length ? m.moneyShort(sum(items, d => d.value)) : '' }; });
  return page('Trattative', [btn(F.closed ? 'Nascondi chiuse' : 'Mostra chiuse', () => { F.closed = !F.closed; redraw(); }), add('Trattativa', () => editDeal())],
    S.deals.length ? board(cols, card, move) : empty('Nessuna trattativa', 'Apri una trattativa quando c’è un lavoro concreto di cui parlare: la segui fase per fase fino alla vendita.'));
}

// ---------- Preventivi ----------
export function quotes() {
  const st = F.quotes;
  const list = S.quotes.filter(q => (!st.status || q.status === st.status) && has(st.q, q.number, q.title, contactName(q.contactId))).sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
  return page('Preventivi', add('Preventivo', () => editQuote()),
    h('div.filters', null, search(st, 'Cerca numero, cliente, oggetto'), tabs({ '': 'Tutti', ...m.QUOTE_STATUS }, st.status, v => { st.status = v; })),
    list.length ? h('div.rows.panel', null, list.map(quoteRow)) : empty(S.quotes.length ? 'Nessun risultato' : 'Nessun preventivo', S.quotes.length ? 'Prova con un altro filtro.' : 'Crea il primo: numerazione, IVA e PDF sono automatici.'));
}
export function quote(id) {
  const q = find('quotes', id);
  if (!q) return page('Preventivo', null, empty('Preventivo non trovato', 'Potrebbe essere stato eliminato.', h('a.btn', { href: '#/preventivi' }, 'Torna ai preventivi')));
  const c = find('contacts', q.contactId), t = m.quoteTotals(q);
  const pdf = async e => {
    const b = e.currentTarget; b.disabled = true;
    try { const { quotePdf } = await import('./pdf.js'); await saveFile(`Preventivo ${q.number}.pdf`, quotePdf(q, S.company, c)); } catch (x) { console.error(x); toast('PDF non creato. Riprova.', true); } finally { b.disabled = false; }
  };
  return [h('a.back', { href: '#/preventivi' }, icon('back'), 'Preventivi'),
    page(q.number, [btn('PDF', pdf, { ic: 'down', kind: 'primary' }), canWrite() && btn('Modifica', () => editQuote(q), { ic: 'edit' }), canWrite() && btn('Duplica', () => editQuote(null, { contactId: q.contactId, title: q.title, items: q.items, discount: q.discount, notes: q.notes }))],
      h('div.cols.even', null,
        h('section.panel', null, h('div.panel-head', null, h('h2', null, q.title || 'Dettaglio'), quoteChip(q)),
          h('div.table', null, h('table', null, h('thead', null, h('tr', null, ['Descrizione', 'Q.tà', 'Prezzo', 'IVA', 'Importo'].map(x => h('th', null, x)))), h('tbody', null, q.items.map(i => h('tr', null, h('td', null, i.desc), h('td', null, Number(i.qty).toLocaleString('it-IT')), h('td', null, m.money(i.price)), h('td', null, i.vat + '%'), h('td', null, m.money(m.lineNet(i)))))))),
          h('dl.sums', null, [t.discount && [`Sconto ${Number(q.discount).toLocaleString('it-IT')}%`, '−' + m.money(t.discount)], ['Imponibile', m.money(t.net)], ...t.vat.map(v => [`IVA ${v.rate}%`, m.money(v.tax)]), ['Totale', m.money(t.total)]].filter(Boolean).flatMap(([a, b]) => [h('dt', null, a), h('dd', null, b)])),
          q.notes && h('p.notes', null, q.notes)),
        h('div', null, h('section.panel', null, h('h2', null, 'Cliente'), c ? contactRow(c) : h('p.quiet', null, 'Contatto eliminato'), h('dl.info', null, h('dt', null, 'Data'), h('dd', null, m.dateFull(q.date)), h('dt', null, 'Valido fino al'), h('dd', null, m.dateFull(q.validUntil) || 'Non indicato'))),
          canWrite() && h('section.panel', null, h('h2', null, 'Stato'), h('div.steps', null, Object.entries(m.QUOTE_STATUS).map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(q.status === k), onclick: () => q.status !== k && setQuoteStatus(q, k) }, l)))))))];
}

// ---------- Follow-up ----------
export function tasks() {
  const t = m.iso(), mineOnly = F.tasks === 'miei';
  const open = S.tasks.filter(x => !x.done && (!mineOnly || x.assignee === S.user.uid)).sort((a, b) => (a.due + (a.time || '99')).localeCompare(b.due + (b.time || '99')));
  const groups = F.tasks === 'fatti' ? [['Completati', S.tasks.filter(x => x.done).sort(byDate('doneOn')).slice(0, 100)]]
    : [['In ritardo', open.filter(x => x.due < t)], ['Oggi', open.filter(x => x.due === t)], ['Prossimi 7 giorni', open.filter(x => x.due > t && x.due <= m.addDays(t, 7))], ['Più avanti', open.filter(x => x.due > m.addDays(t, 7))]];
  const some = groups.filter(g => g[1].length);
  return page('Follow-up', add('Follow-up', () => editTask()), h('div.filters', null, tabs({ aperti: 'Da fare', ...(S.members.length > 1 ? { miei: 'Assegnati a me' } : {}), fatti: 'Completati' }, F.tasks, v => { F.tasks = v; })),
    some.length ? some.map(([l, a]) => section(l, h('span.count', null, String(a.length)), h('div.rows', null, a.map(x => taskRow(x))))) : empty('Tutto fatto', 'Quando programmi una chiamata o un’email la ritrovi qui, in ordine di data.'));
}

// ---------- Vendite ----------
export function sales() {
  const years = [...new Set([m.iso().slice(0, 4), ...S.sales.map(s => s.date.slice(0, 4))])].sort().reverse();
  const y = years.includes(F.sales.year) ? F.sales.year : years[0];
  const list = S.sales.filter(s => s.date.startsWith(y)).sort(byDate('date')), tot = sum(list, s => s.amount), due = sum(list.filter(s => !s.paid), s => s.amount);
  const csv = () => saveText(`vendite-${y}.csv`, m.toCsv([['Data', 'Descrizione', 'Contatto', 'Importo netto', 'Incassata'], ...list.map(s => [m.dateFull(s.date), s.description, contactName(s.contactId), (s.amount / 100).toFixed(2).replace('.', ','), s.paid ? 'Sì' : 'No'])]), 'text/csv;charset=utf-8');
  return page('Vendite', [list.length > 0 && btn('CSV', csv, { ic: 'down' }), add('Vendita', () => editSale())],
    h('div.filters', null, tabs(Object.fromEntries(years.slice(0, 5).map(x => [x + ' ', x])), y + ' ', v => { F.sales.year = v.trim(); })),
    list.length ? [h('p.total', null, h('b', null, m.money(tot)), due ? ` nel ${y}, di cui ${m.money(due)} da incassare. IVA esclusa.` : ` nel ${y}, tutto incassato. IVA esclusa.`), h('div.rows.panel', null, list.map(saleRow))] : empty(`Nessuna vendita nel ${y}`, 'Le vendite arrivano da sole quando vinci una trattativa o un preventivo viene accettato.'));
}
