import * as api from './backend.js';
import * as m from './model.js';
import { S, put, del, find, contactName, isAdmin, canWrite } from './state.js';
import { h, btn, iconBtn, formDialog, confirmBox, toast } from './ui.js';

const contactItems = () => [...S.contacts].sort((a, b) => a.name.localeCompare(b.name, 'it')).map(c => ({ id: c.id, label: c.name, hint: c.company || c.email }));
const dealItems = cid => () => S.deals.filter(d => !cid() || d.contactId === cid()).map(d => ({ id: d.id, label: d.title, hint: contactName(d.contactId) }));
const quick = name => ({ id: put('contacts', null, m.newContact({ name: name.slice(0, 160) }), name), label: name });
const contactField = (extra = {}) => ({ k: 'contactId', label: 'Contatto', type: 'picker', items: contactItems, onCreate: quick, placeholder: 'Cerca o crea', required: true, ...extra });
const memberOptions = () => Object.fromEntries([['', 'Nessuno'], ...S.members.map(x => [x.id, x.name])]);
const trash = (coll, x, label, note) => x && (coll === 'tasks' ? canWrite() : isAdmin()) ? async () => (await confirmBox('Eliminare?', `“${label}” verrà eliminato per tutti. ${note || ''} L’operazione non si può annullare.`, 'Elimina')) && del(coll, x.id, label) : undefined;

export function editContact(c, preset = {}) {
  formDialog(c ? 'Modifica contatto' : 'Nuovo contatto', {
    values: c || m.newContact(preset),
    fields: [
      { k: 'name', label: 'Nome', required: true, max: 160 },
      { k: 'kind', label: 'Tipo', type: 'select', options: { persona: 'Persona', azienda: 'Azienda' }, half: true },
      { k: 'status', label: 'Stato', type: 'select', options: m.CONTACT_STATUS, half: true },
      { k: 'company', label: 'Azienda', max: 160, half: true }, { k: 'role', label: 'Ruolo', max: 100, half: true },
      { k: 'email', label: 'Email', type: 'email', max: 254, half: true }, { k: 'phone', label: 'Telefono', type: 'tel', max: 40, half: true },
      { k: 'address', label: 'Indirizzo', max: 300 },
      { k: 'vat', label: 'P. IVA o codice fiscale', max: 32, half: true }, { k: 'source', label: 'Come ci ha trovati', max: 60, half: true, placeholder: 'Passaparola, sito…' },
      { k: 'notes', label: 'Note', type: 'textarea', max: 5000 },
      { k: 'marketing', label: 'Ha acconsentito a ricevere comunicazioni commerciali', type: 'check' },
    ],
    onDelete: trash('contacts', c, c?.name, 'Trattative, preventivi e vendite collegati restano, senza nome.'),
    onSubmit: v => {
      if (v.email && !m.emailOk(v.email)) return 'Indirizzo email non valido.';
      const dup = !c && v.email && S.contacts.find(x => x.email.toLowerCase() === v.email.toLowerCase());
      if (dup) return `Esiste già un contatto con questa email: ${dup.name}.`;
      const id = put('contacts', c?.id, c ? v : { ...v, leadStage: 'nuovo' }, v.name);
      toast('Contatto salvato'); if (!c) location.hash = '#/contatti/' + id;
    },
  });
}

export function editDeal(d, preset = {}) {
  formDialog(d ? 'Modifica trattativa' : 'Nuova trattativa', {
    values: d ? { ...d, value: m.moneyInput(d.value) } : { stage: 'nuova', probability: 10, ...preset, value: '' },
    fields: [
      { k: 'title', label: 'Titolo', required: true, max: 160, placeholder: 'Es. Rifacimento sito' }, contactField(),
      { k: 'value', label: 'Valore, IVA esclusa', type: 'money', half: true, placeholder: '0,00' }, { k: 'expected', label: 'Chiusura prevista', type: 'date', half: true },
      { k: 'stage', label: 'Fase', type: 'select', options: Object.fromEntries(Object.entries(m.STAGES).map(([k, v]) => [k, v.label])), half: true, onChange: (v, f) => { f.wrap.probability.querySelector('input').value = m.STAGES[v].p; } },
      { k: 'probability', label: 'Probabilità %', type: 'number', half: true },
      { k: 'notes', label: 'Note', type: 'textarea', max: 5000 },
    ],
    onDelete: trash('deals', d, d?.title),
    onSubmit: v => {
      const value = m.parseMoney(v.value), p = Number(v.probability);
      if (!(value >= 0)) return 'Valore non valido.';
      if (!Number.isInteger(p) || p < 0 || p > 100) return 'La probabilità va da 0 a 100.';
      const { stage, ...rest } = { ...v, value, probability: p };
      const base = d || { stage: 'nuova', lostReason: '', closedOn: '' };
      const id = put('deals', d?.id, d ? { ...rest, stage: d.stage } : { ...rest, stage: m.OPEN_STAGES.includes(stage) ? stage : 'nuova', lostReason: '', closedOn: '' }, v.title);
      if (stage !== base.stage && (d || !m.OPEN_STAGES.includes(stage))) moveDeal({ ...base, ...rest, id }, stage); else toast('Trattativa salvata');
    },
  });
}

export function moveDeal(d, stage) {
  if (stage === d.stage) return;
  const label = `${d.title}: ${m.STAGES[stage].label}`;
  if (stage === 'persa') {
    formDialog('Trattativa persa', { submit: 'Segna come persa', fields: [{ k: 'lostReason', label: 'Motivo', max: 300, placeholder: 'Prezzo, tempi, ha scelto un altro…' }],
      onSubmit: v => { put('deals', d.id, { stage, probability: 0, closedOn: m.iso(), lostReason: v.lostReason }, label, 'cambio fase'); toast('Trattativa chiusa'); } });
    return;
  }
  put('deals', d.id, { stage, probability: m.STAGES[stage].p, closedOn: stage === 'vinta' ? m.iso() : '', lostReason: '' }, label, 'cambio fase');
  const c = find('contacts', d.contactId);
  if (stage === 'vinta') {
    if (c && c.status !== 'cliente') put('contacts', c.id, { status: 'cliente' }, c.name);
    if (!S.sales.some(s => s.dealId === d.id)) return editSale(null, { description: d.title, contactId: d.contactId, dealId: d.id, amount: m.moneyInput(d.value) }, 'Trattativa vinta: registra la vendita');
  }
  toast(`Spostata in “${m.STAGES[stage].label}”`);
}

export function editTask(t, preset = {}) {
  let cid = t?.contactId || preset.contactId || '';
  formDialog(t ? 'Modifica follow-up' : 'Nuovo follow-up', {
    values: t || { type: 'chiamata', due: m.iso(), assignee: S.user.uid, ...preset },
    fields: [
      { k: 'title', label: 'Cosa fare', required: true, max: 200, placeholder: 'Es. Richiamare per il preventivo' },
      { k: 'type', label: 'Tipo', type: 'select', options: m.TASK_TYPES }, { k: 'due', label: 'Data', type: 'date', required: true, half: true }, { k: 'time', label: 'Ora', type: 'time', half: true },
      contactField({ required: false, onPick: v => { cid = v; } }),
      { k: 'dealId', label: 'Trattativa', type: 'picker', items: dealItems(() => cid), placeholder: 'Facoltativa' },
      S.members.length > 1 && { k: 'assignee', label: 'Assegnato a', type: 'select', options: memberOptions() },
      { k: 'notes', label: 'Note', type: 'textarea', max: 3000 },
    ],
    onDelete: trash('tasks', t, t?.title),
    onSubmit: v => { put('tasks', t?.id, t ? v : { assignee: S.user.uid, ...v, done: false, doneOn: '' }, v.title); toast('Follow-up salvato'); },
  });
}
export function toggleTask(t) {
  put('tasks', t.id, { done: !t.done, doneOn: t.done ? '' : m.iso() }, t.title, t.done ? 'riapertura' : 'completamento');
  if (!t.done) {
    const deal = find('deals', t.dealId);
    const openNext = deal && m.isOpen(deal) && !S.tasks.some(x => x.id !== t.id && x.dealId === deal.id && !x.done);
    if (openNext) editTask(null, { contactId: deal.contactId, dealId: deal.id, due: m.addDays(m.iso(), 7), title: '' }); else toast('Fatto');
  }
}

export function editSale(s, preset = {}, title) {
  formDialog(title || (s ? 'Modifica vendita' : 'Nuova vendita'), {
    values: s ? { ...s, amount: m.moneyInput(s.amount) } : { date: m.iso(), ...preset },
    fields: [
      { k: 'description', label: 'Descrizione', required: true, max: 200 }, contactField(),
      { k: 'amount', label: 'Importo, IVA esclusa', type: 'money', required: true, half: true }, { k: 'date', label: 'Data', type: 'date', required: true, half: true },
      { k: 'paid', label: 'Già incassata', type: 'check' }, { k: 'notes', label: 'Note', type: 'textarea', max: 3000 },
    ],
    onDelete: trash('sales', s, s?.description),
    onSubmit: v => {
      const amount = m.parseMoney(v.amount);
      if (!(amount >= 0)) return 'Importo non valido.';
      put('sales', s?.id, { ...v, amount, ...(s ? {} : { dealId: preset.dealId || '', quoteId: preset.quoteId || '' }) }, v.description);
      const c = find('contacts', v.contactId);
      if (!s && c && c.status !== 'cliente') put('contacts', c.id, { status: 'cliente' }, c.name);
      toast('Vendita registrata');
    },
  });
}

export function editQuote(q, preset = {}) {
  let cid = q?.contactId || preset.contactId || '';
  const src = q || preset;
  let items = (src.items || [{ desc: '', qty: 1, price: 0, vat: 22 }]).map(i => ({ desc: i.desc, qty: String(i.qty).replace('.', ','), price: m.moneyInput(i.price), vat: i.vat }));
  const list = h('div.lines'), sum = h('dl.sums');
  let disc = String(src.discount || '').replace('.', ',');
  const read = () => items.map(i => ({ desc: i.desc.trim(), qty: m.parseNumber(i.qty), price: m.parseMoney(i.price), vat: Number(i.vat) }));
  const total = () => {
    const t = m.quoteTotals({ items: read().map(i => ({ ...i, qty: i.qty || 0, price: i.price || 0 })), discount: m.parseNumber(disc) || 0 });
    sum.replaceChildren(...[['Imponibile', t.net], ['IVA', t.tax], ['Totale', t.total]].flatMap(([a, b]) => [h('dt', null, a), h('dd', null, m.money(b))]));
  };
  const draw = () => {
    list.replaceChildren(...items.map((i, n) => {
      const f = (k, label, cls, props) => h('label', { class: cls }, h('span', null, label), h('input', { type: 'text', value: i[k], oninput: e => { i[k] = e.target.value; total(); }, ...props }));
      return h('div.line', null, f('desc', 'Descrizione', 'desc', { maxlength: 500 }), f('qty', 'Q.tà', 'qty', { inputmode: 'decimal', maxlength: 10 }), f('price', 'Prezzo', 'price', { inputmode: 'decimal', maxlength: 14, placeholder: '0,00' }),
        h('label.vat', null, h('span', null, 'IVA'), h('select', { value: i.vat, onchange: e => { i.vat = Number(e.target.value); total(); } }, m.VAT_RATES.map(r => h('option', { value: r }, r + '%')))),
        iconBtn('trash', 'Togli riga', () => { items.splice(n, 1); if (!items.length) items.push({ desc: '', qty: '1', price: '', vat: 22 }); draw(); }));
    }), btn('Aggiungi riga', () => { if (items.length < 60) { items.push({ desc: '', qty: '1', price: '', vat: items.at(-1)?.vat ?? 22 }); draw(); list.querySelectorAll('.desc input')[items.length - 1].focus(); } }, { ic: 'plus' }));
    total();
  };
  draw();
  const d = formDialog(q ? `Preventivo ${q.number}` : 'Nuovo preventivo', {
    wide: true, values: q ? { ...q, discount: disc } : { date: m.iso(), validUntil: m.addDays(m.iso(), 30), ...preset, discount: disc },
    fields: [
      contactField({ half: true, onPick: v => { cid = v; } }), { k: 'dealId', label: 'Trattativa', type: 'picker', items: dealItems(() => cid), placeholder: 'Facoltativa', half: true },
      { k: 'title', label: 'Oggetto', max: 160 }, { k: 'date', label: 'Data', type: 'date', required: true, half: true }, { k: 'validUntil', label: 'Valido fino al', type: 'date', half: true },
      { node: list }, { k: 'discount', label: 'Sconto %', type: 'number', half: true }, { node: sum }, { k: 'notes', label: 'Note sul preventivo', type: 'textarea', max: 3000 },
    ],
    onDelete: trash('quotes', q, q?.number),
    onSubmit: async v => {
      const rows = read().filter(i => i.desc || i.price), discount = m.parseNumber(v.discount);
      if (!rows.length) return 'Aggiungi almeno una riga.';
      if (rows.some(i => !i.desc || !(i.qty > 0) || !(i.price >= 0))) return 'Ogni riga richiede descrizione, quantità e prezzo validi.';
      if (!(discount >= 0 && discount <= 100)) return 'Lo sconto va da 0 a 100.';
      const data = { ...v, items: rows, discount };
      if (q) { put('quotes', q.id, data, q.number); toast('Preventivo salvato'); return; }
      try { const r = await api.createQuote(S.cid, { ...data, status: 'bozza' }, S.company.quotePrefix); toast(`Creato ${r.number}`); location.hash = '#/preventivi/' + r.id; } catch (e) { return api.errorText(e); }
    },
  });
  d.addEventListener('input', e => { if (e.target.closest('.field')?.querySelector('label')?.textContent === 'Sconto %') { disc = e.target.value; total(); } });
}
export function setQuoteStatus(q, status) {
  put('quotes', q.id, { status }, `${q.number}: ${m.QUOTE_STATUS[status]}`, 'cambio stato');
  const deal = find('deals', q.dealId);
  if (status === 'inviato') {
    if (deal && ['nuova', 'analisi'].includes(deal.stage)) put('deals', deal.id, { stage: 'proposta', probability: m.STAGES.proposta.p }, deal.title, 'cambio fase');
    if (!S.tasks.some(t => !t.done && t.contactId === q.contactId)) return editTask(null, { title: `Sentire per il preventivo ${q.number}`, contactId: q.contactId, dealId: q.dealId, due: m.addDays(m.iso(), 5) });
  }
  if (status === 'accettato') {
    if (deal && m.isOpen(deal)) put('deals', deal.id, { stage: 'vinta', probability: 100, closedOn: m.iso(), lostReason: '' }, deal.title, 'cambio fase');
    if (!S.sales.some(s => s.quoteId === q.id || (q.dealId && s.dealId === q.dealId)))
      return editSale(null, { description: q.title || `Preventivo ${q.number}`, contactId: q.contactId, dealId: q.dealId, quoteId: q.id, amount: m.moneyInput(m.quoteTotals(q).net) }, 'Preventivo accettato: registra la vendita');
  }
  toast('Stato aggiornato');
}
