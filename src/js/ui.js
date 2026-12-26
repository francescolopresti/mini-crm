// Mattoncini dell'interfaccia. I testi passano SEMPRE da nodi di testo: nessun innerHTML in tutta l'app.
export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'vars') for (const [a, b] of Object.entries(v)) el.style.setProperty(a, b);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  add(el, kids);
  if (name === 'select' && props?.value !== undefined) el.value = props.value;
  return el;
}
function add(el, kids) { for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined && k !== false) el.append(k); }

const P = {
  today: 'M4 5h16v15H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4', contacts: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-7 7-7s7 3 7 7M16 3.5a4 4 0 0 1 0 7M18 14.5c2.500 1 4 3.500 4 6.500',
  leads: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01', deals: 'M4 4h4v16H4zM10 4h4v11h-4zM16 4h4v7h-4z',
  quotes: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5', tasks: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', sales: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', more: 'M5 12h.01M12 12h.01M19 12h.01',
  plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', phone: 'M5 3h4l2 5-2.500 1.500a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z',
  mail: 'M3 5h18v14H3zM3 7l9 6 9-6', chat: 'M21 12a8 8 0 0 1-12 7l-5 1 1.500-4.500A8 8 0 1 1 21 12z', edit: 'M4 20h4L20 8l-4-4L4 16z', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7',
  down: 'M12 4v12M6 11l6 6 6-6M4 21h16', up: 'M12 17V5M6 10l6-6 6 6M4 21h16', out: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9', check: 'M5 12l5 5L20 7', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5', trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
};
export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', P[name]); s.append(p);
  return s;
}
export const btn = (label, onclick, { kind = '', ic, ...rest } = {}) => h('button.btn', { type: 'button', class: kind, onclick, ...rest }, ic && icon(ic), label && h('span', null, label));
export const iconBtn = (ic, label, onclick, props) => h('button.icon-btn', { type: 'button', 'aria-label': label, title: label, onclick, ...props }, icon(ic));
export const chip = (label, tone = '') => h('span.chip', { class: tone }, label);
export const empty = (title, text, action) => h('div.empty', null, h('strong', null, title), h('p', null, text), action);

let box;
const toastHost = not => [...document.querySelectorAll('dialog[open]')].filter(d => d !== not).pop() || document.body;
export function toast(msg, bad) {
  // Il contenitore vive nella finestra aperta, altrimenti resterebbe sotto al suo sfondo.
  box?.remove();
  box = h('div.toast', { role: 'status', class: bad ? 'bad' : '' }, msg);
  toastHost().append(box);
  const b = box;
  setTimeout(() => b.remove(), bad ? 6000 : 3000);
}

export function dialog(title, body, { wide, onclose } = {}) {
  const d = h('dialog', { class: wide ? 'wide' : '', 'aria-label': title },
    h('header', null, h('h2', null, title), iconBtn('x', 'Chiudi', () => d.close())), body);
  d.addEventListener('close', () => {
    if (box && d.contains(box)) toastHost(d).append(box); // il messaggio sopravvive alla finestra
    d.remove(); onclose?.();
  });
  document.body.append(d);
  d.showModal();
  return d;
}
export function confirmBox(title, text, okLabel, { danger = true } = {}) {
  return new Promise(res => {
    let ok = false;
    const d = dialog(title, h('div.body', null, h('p', null, text),
      h('footer', null, btn('Annulla', () => d.close()), btn(okLabel, () => { ok = true; d.close(); }, { kind: danger ? 'danger' : 'primary' }))), { onclose: () => res(ok) });
  });
}

// Ricerca di un elemento collegato (contatto, trattativa).
export function picker({ id, items, value, placeholder, onCreate, onPick }) {
  let sel = value || '', hi = 0, list = [];
  const label = v => items().find(i => i.id === v)?.label || '';
  const input = h('input', { id, type: 'text', autocomplete: 'off', role: 'combobox', 'aria-expanded': 'false', placeholder, value: label(sel) });
  const menu = h('div.menu', { role: 'listbox', hidden: true });
  const close = () => { menu.hidden = true; input.setAttribute('aria-expanded', 'false'); };
  const pick = i => { sel = i ? i.id : ''; input.value = i ? i.label : ''; close(); onPick?.(sel); };
  const draw = () => {
    const q = input.value.trim().toLowerCase(), same = q === label(sel).toLowerCase();
    list = items().filter(i => !q || same || (i.label + ' ' + (i.hint || '')).toLowerCase().includes(q)).slice(0, 7).map(i => ({ ...i, go: () => pick(i) }));
    if (onCreate && q && !same) list.push({ label: `Crea “${input.value.trim()}”`, make: true, go: () => { const i = onCreate(input.value.trim()); if (i) pick(i); } });
    hi = Math.min(hi, Math.max(0, list.length - 1));
    menu.replaceChildren(...list.map((i, n) => h('button', { type: 'button', role: 'option', tabindex: '-1', class: (n === hi ? 'on ' : '') + (i.make ? 'make' : ''), onpointerdown: e => { e.preventDefault(); i.go(); } }, h('span', null, i.label), i.hint && h('small', null, i.hint))));
    menu.hidden = !list.length; input.setAttribute('aria-expanded', String(!menu.hidden));
  };
  input.addEventListener('focus', () => { input.select(); hi = 0; draw(); });
  input.addEventListener('input', () => { hi = 0; if (!input.value) { sel = ''; onPick?.(''); } draw(); });
  input.addEventListener('blur', () => { close(); input.value = label(sel); });
  input.addEventListener('keydown', e => {
    if (menu.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length; draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); list[hi]?.go(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  });
  return { el: h('div.picker', null, input, menu), get: () => sel, set: v => { sel = v; input.value = label(v); } };
}

let uidn = 0;
/* Modulo generato da una descrizione dei campi.
   campo: { k, label, type, options, required, max, half, hint, ... } */
export function form({ fields, values = {}, submit = 'Salva', onSubmit, extra, onDelete, cancel }) {
  const get = {}, wrap = {};
  const err = h('p.form-error', { role: 'alert', hidden: true });
  const els = fields.filter(Boolean).map(f => {
    if (f.node) return f.node;
    const id = 'f' + ++uidn, v = values[f.k];
    let inp;
    if (f.type === 'select') { inp = h('select', { id, value: v ?? '' }, Object.entries(f.options).map(([a, b]) => h('option', { value: a }, b))); get[f.k] = () => inp.value; }
    else if (f.type === 'textarea') { inp = h('textarea', { id, rows: f.rows || 3, maxlength: f.max || 3000, value: v || '' }); get[f.k] = () => inp.value.trim(); }
    else if (f.type === 'check') {
      inp = h('input', { id, type: 'checkbox' }); inp.checked = !!v; get[f.k] = () => inp.checked;
      return wrap[f.k] = h('label.check', { for: id }, inp, h('span', null, f.label, f.hint && h('small', null, f.hint)));
    } else if (f.type === 'picker') { const p = picker({ id, value: v, ...f }); inp = p.el; get[f.k] = p.get; }
    else {
      const t = f.type === 'number' || f.type === 'money' ? 'text' : f.type || 'text';
      inp = h('input', { id, type: t, maxlength: f.max, autocomplete: f.autocomplete || 'off', placeholder: f.placeholder, inputmode: f.type === 'money' || f.type === 'number' ? 'decimal' : f.inputmode, value: v ?? '', autocapitalize: t === 'email' ? 'none' : undefined, spellcheck: t === 'email' || t === 'password' ? 'false' : undefined });
      get[f.k] = () => (t === 'password' ? inp.value : inp.value.trim());
    }
    inp.addEventListener('change', () => f.onChange?.(get[f.k](), api));
    return wrap[f.k] = h('div.field', { class: f.half ? 'half' : '' }, h('label', { for: id }, f.label, f.required && h('span.req', { 'aria-hidden': 'true' }, ' *')), inp, f.hint && h('small', null, f.hint));
  });
  const go = h('button.btn.primary', { type: 'submit' }, h('span', null, submit));
  const fail = (msg, k) => { err.textContent = msg; err.hidden = false; const el = k && wrap[k]?.querySelector('input,select,textarea'); el?.focus(); err.scrollIntoView({ block: 'nearest' }); };
  const el = h('form.body', { novalidate: true, onsubmit: async e => {
    e.preventDefault();
    err.hidden = true;
    const out = {};
    for (const f of fields) if (f && f.k) { out[f.k] = get[f.k](); if (f.required && !out[f.k]) return fail(`Compila “${f.label}”.`, f.k); }
    go.disabled = true;
    try { const r = await onSubmit(out, api); if (typeof r === 'string') fail(r); }
    finally { go.disabled = false; }
  } }, h('div.grid', null, els), extra, err, h('footer', null, onDelete && iconBtn('trash', 'Elimina', onDelete, { class: 'left' }), cancel && btn('Annulla', cancel), go));
  const api = { el, get: k => get[k](), fail, wrap };
  return api;
}
export function formDialog(title, opts) {
  let d;
  const f = form({ ...opts, cancel: () => d.close(),
    onDelete: opts.onDelete && (async () => { if (await opts.onDelete()) d.close(); }),
    onSubmit: async (v, api) => { const r = await opts.onSubmit(v, api); if (typeof r === 'string') return r; d.close(); } });
  d = dialog(title, f.el, opts);
  return d;
}
