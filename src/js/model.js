// Logica pura (senza DOM né rete): fasi, importi, totali, CSV, validazioni.
export const ROLES = { admin: 'Amministratore', editor: 'Operatore', viewer: 'Sola lettura' };
export const LEAD_STAGES = { nuovo: 'Nuovo', contattato: 'Contattato', qualificato: 'Qualificato' };
export const CONTACT_STATUS = { lead: 'Potenziale', cliente: 'Cliente', perso: 'Non interessato' };
export const STAGES = {
  nuova: { label: 'Nuova', p: 10 }, analisi: { label: 'Analisi', p: 30 }, proposta: { label: 'Proposta', p: 50 },
  negoziazione: { label: 'Negoziazione', p: 75 }, vinta: { label: 'Vinta', p: 100 }, persa: { label: 'Persa', p: 0 },
};
export const OPEN_STAGES = ['nuova', 'analisi', 'proposta', 'negoziazione'];
export const isOpen = d => OPEN_STAGES.includes(d.stage);
export const QUOTE_STATUS = { bozza: 'Bozza', inviato: 'Inviato', accettato: 'Accettato', rifiutato: 'Rifiutato' };
export const TASK_TYPES = { chiamata: 'Chiamata', email: 'Email', incontro: 'Incontro', altro: 'Altro' };
export const VAT_RATES = [22, 10, 5, 4, 0];

// ---------- Importi: sempre in centesimi interi ----------
const eur = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
const eur0 = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' });
export const money = c => eur.format((c || 0) / 100);
export const moneyShort = c => eur0.format(Math.round((c || 0) / 100));
export function parseNumber(v) {
  let t = String(v ?? '').replace(/[€\s\u00a0]/g, '');
  if (!t) return 0;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ''); // 1.500 = millecinquecento
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}
export const parseMoney = v => { const n = parseNumber(v); return Number.isNaN(n) ? NaN : Math.round(n * 100); };
export const moneyInput = c => (c ? (c / 100).toLocaleString('it-IT', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2, useGrouping: 'always' }) : '');

export const lineNet = i => Math.round((Number(i.qty) || 0) * (i.price || 0));
export function quoteTotals(q) {
  const byRate = new Map();
  let gross = 0;
  for (const i of q.items || []) {
    const n = lineNet(i);
    gross += n;
    byRate.set(i.vat, (byRate.get(i.vat) || 0) + n);
  }
  const k = 1 - (Number(q.discount) || 0) / 100;
  const net = Math.round(gross * k);
  // L'imponibile scontato si ripartisce per aliquota; l'ultimo scaglione assorbe l'arrotondamento.
  const rates = [...byRate.keys()].sort((a, b) => b - a);
  let left = net;
  const vat = rates.map((r, ix) => {
    const base = ix === rates.length - 1 ? left : Math.round(byRate.get(r) * k);
    left -= base;
    return { rate: r, base, tax: Math.round(base * r / 100) };
  });
  const tax = vat.reduce((a, v) => a + v.tax, 0);
  return { gross, discount: gross - net, net, vat, tax, total: net + tax };
}
export const nextQuoteNumber = (counter, year, prefix = '') => {
  const n = counter && counter.year === year ? counter.n + 1 : 1;
  const y = counter && counter.year > year ? counter.year : year; // orologio del dispositivo indietro
  const nn = counter && counter.year > year ? counter.n + 1 : n;
  return { year: y, n: nn, last: `${prefix ? prefix + '-' : ''}${y}-${String(nn).padStart(3, '0')}` };
};

// ---------- Date (giorno locale, AAAA-MM-GG) ----------
export const iso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fromIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = fromIso(s); d.setDate(d.getDate() + n); return iso(d); };
export const daysBetween = (a, b) => Math.round((fromIso(b) - fromIso(a)) / 864e5);
export function dayLabel(s, today = iso()) {
  if (!s) return 'Senza data';
  const n = daysBetween(today, s);
  if (n === 0) return 'Oggi';
  if (n === 1) return 'Domani';
  if (n === -1) return 'Ieri';
  const d = fromIso(s);
  return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', ...(s.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) });
}
export const dateFull = s => (s ? fromIso(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');

export function monthlySales(sales, today = iso(), months = 6) {
  const base = fromIso(today);
  return Array.from({ length: months }, (_, i) => {
    const d = new Date(base.getFullYear(), base.getMonth() - (months - 1 - i), 1);
    const key = iso(d).slice(0, 7);
    return { key, label: d.toLocaleDateString('it-IT', { month: 'short' }), total: sales.filter(s => s.date.startsWith(key)).reduce((a, s) => a + s.amount, 0) };
  });
}
export const dealsWithoutNextStep = (deals, tasks) => {
  const covered = new Set(tasks.filter(t => !t.done && t.dealId).map(t => t.dealId));
  return deals.filter(d => isOpen(d) && !covered.has(d.id));
};

// ---------- CSV ----------
// I valori che un foglio di calcolo eseguirebbe come formula vengono neutralizzati con un apostrofo.
export function toCsv(rows) {
  const cell = v => {
    let t = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
    return /[";\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  };
  return '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n');
}
export function parseCsv(text) {
  text = text.replace(/^\ufeff/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const sep = [';', ',', '\t'].map(c => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c;
    } else if (c === '"' && cur === '') q = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim())).map(r => r.map(x => x.trim().replace(/^'(?=[=+\-@])/, '')));
}
const HEAD = {
  name: ['nome', 'name', 'nominativo', 'nomecompleto', 'fullname', 'ragionesociale'], first: ['firstname', 'nomeproprio'], last: ['cognome', 'lastname'],
  company: ['azienda', 'societa', 'company', 'organization', 'organizationname'], role: ['ruolo', 'role', 'jobtitle', 'mansione'],
  email: ['email', 'mail', 'postaelettronica', 'indirizzoemail', 'email1value'], phone: ['telefono', 'phone', 'cellulare', 'mobile', 'tel', 'phone1value'],
  address: ['indirizzo', 'address'], vat: ['partitaiva', 'piva', 'vat', 'pivacf', 'codicefiscale'], source: ['origine', 'fonte', 'source'], notes: ['note', 'notes'], status: ['stato', 'status'],
};
export function contactsFromCsv(rows) {
  const norm = x => x.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  const head = rows[0].map(norm);
  const col = {};
  for (const [k, names] of Object.entries(HEAD)) { const i = head.findIndex(x => names.includes(x)); if (i >= 0) col[k] = i; }
  const g = (r, k, max) => (col[k] === undefined ? '' : (r[col[k]] || '')).slice(0, max);
  return rows.slice(1).map(r => {
    const name = [g(r, 'name', 100) || g(r, 'first', 60), g(r, 'last', 60)].filter(Boolean).join(' ') || g(r, 'company', 160) || g(r, 'email', 160);
    const st = g(r, 'status', 30).toLowerCase();
    return newContact({
      name: name.slice(0, 160), company: g(r, 'company', 160), role: g(r, 'role', 100), email: g(r, 'email', 254), phone: g(r, 'phone', 40),
      address: g(r, 'address', 300), vat: g(r, 'vat', 32), source: g(r, 'source', 60), notes: g(r, 'notes', 5000), status: st.startsWith('client') ? 'cliente' : 'lead',
    });
  }).filter(c => c.name);
}
export const newContact = (o = {}) => ({ kind: 'persona', name: '', company: '', role: '', email: '', phone: '', address: '', vat: '', status: 'lead', leadStage: 'nuovo', source: '', notes: '', marketing: false, ...o });

// ---------- Password ----------
export const MIN_PASSWORD = 12;
export function passwordProblem(p, email = '') {
  if (p.length < MIN_PASSWORD) return `Usa almeno ${MIN_PASSWORD} caratteri.`;
  if (p.length > 128) return 'Massimo 128 caratteri.';
  if (!/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p)) return 'Servono almeno una maiuscola, una minuscola e un numero.';
  if (new Set(p).size < 6) return 'Troppi caratteri ripetuti.';
  const user = email.split('@')[0].toLowerCase();
  if (user.length > 3 && p.toLowerCase().includes(user)) return 'Non usare il tuo indirizzo email nella password.';
  return '';
}
export const emailOk = e => /^[^\s@/]+@[^\s@/]+\.[^\s@/]{2,}$/.test(e) && e.length <= 254;
export const waNumber = p => { let n = p.replace(/[^\d+]/g, ''); if (n.startsWith('+')) return n.slice(1); if (n.startsWith('00')) return n.slice(2); return /^3\d{8,9}$/.test(n) ? '39' + n : n; };
