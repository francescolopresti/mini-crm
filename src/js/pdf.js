import { jsPDF } from 'jspdf';
import { money, quoteTotals, lineNet, dateFull } from './model.js';

const clean = s => String(s ?? '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/[\u00a0\u202f]/g, ' ').replace(/\u2026/g, '...').replace(/[^\n\x20-\xff€]/g, '');
export function quotePdf(q, company, contact) {
  const d = new jsPDF({ unit: 'mm', format: 'a4' });
  const L = 18, R = 192, INK = [22, 32, 43], SOFT = [96, 108, 120], LINE = [208, 214, 220];
  let y = 22;
  const text = (s, x, yy, { size = 10, bold, color = INK, align } = {}) => { d.setFont('helvetica', bold ? 'bold' : 'normal'); d.setFontSize(size); d.setTextColor(...color); d.text(clean(s), x, yy, { align }); };
  const wrap = (s, w, size = 10) => { d.setFont('helvetica', 'normal'); d.setFontSize(size); return d.splitTextToSize(clean(s), w); };
  const rule = (yy, c = LINE) => { d.setDrawColor(...c); d.setLineWidth(0.25); d.line(L, yy, R, yy); };
  const block = (lines, x, yy) => { for (const l of lines) { text(l, x, yy, { size: 9, color: SOFT }); yy += 4.5; } return yy; };

  const nm = wrap(company.name, 100, 15);
  nm.forEach((l, i) => text(l, L, y + i * 6.5, { size: 15, bold: true }));
  const yl = block([...wrap(company.address, 90, 9), company.vat && 'P. IVA ' + company.vat, [company.email, company.phone].filter(Boolean).join('  ·  ')].filter(Boolean), L, y + nm.length * 6.5);
  text('Preventivo', R, y, { size: 15, bold: true, align: 'right' });
  text(q.number, R, y + 6.5, { align: 'right' });
  text('Data ' + dateFull(q.date), R, y + 12, { size: 9, color: SOFT, align: 'right' });
  if (q.validUntil) text('Valido fino al ' + dateFull(q.validUntil), R, y + 16.5, { size: 9, color: SOFT, align: 'right' });
  y = Math.max(yl, y + 20) + 6; rule(y); y += 8;

  text('Per', L, y, { size: 9, color: SOFT }); y += 5;
  text(contact?.name || '', L, y, { size: 11, bold: true }); y += 5;
  y = block([contact?.company, ...wrap(contact?.address || '', 100, 9), contact?.vat && 'P. IVA / C.F. ' + contact.vat, contact?.email].filter(Boolean), L, y) + 4;
  if (q.title) { for (const l of wrap(q.title, R - L, 12)) { text(l, L, y + 2, { size: 12, bold: true }); y += 6; } y += 3; }

  const head = () => { text('Descrizione', L, y, { size: 9, color: SOFT }); text('Q.tà', 122, y, { size: 9, color: SOFT, align: 'right' }); text('Prezzo', 149, y, { size: 9, color: SOFT, align: 'right' }); text('IVA', 164, y, { size: 9, color: SOFT, align: 'right' }); text('Importo', R, y, { size: 9, color: SOFT, align: 'right' }); y += 2.5; rule(y, INK); y += 5.5; };
  const room = (n, withHead) => { if (y + n > 276) { d.addPage(); y = 22; if (withHead) head(); } };
  head();
  for (const i of q.items) {
    const ls = wrap(i.desc, 88);
    room(ls.length * 4.6 + 4, true);
    ls.forEach((l, n) => text(l, L, y + n * 4.6));
    text(Number(i.qty).toLocaleString('it-IT'), 122, y, { align: 'right' }); text(money(i.price), 149, y, { align: 'right' }); text(i.vat + '%', 164, y, { align: 'right' }); text(money(lineNet(i)), R, y, { align: 'right' });
    y += ls.length * 4.6 + 1; rule(y); y += 5.5;
  }
  const t = quoteTotals(q);
  const sums = [...(t.discount ? [['Subtotale', money(t.gross)], [`Sconto ${Number(q.discount).toLocaleString('it-IT')}%`, '-' + money(t.discount)]] : []), ['Imponibile', money(t.net)], ...t.vat.map(v => [`IVA ${v.rate}%`, money(v.tax)])];
  room(sums.length * 5.5 + 14);
  y += 2;
  for (const [a, b] of sums) { text(a, 149, y, { align: 'right', color: SOFT }); text(b, R, y, { align: 'right' }); y += 5.5; }
  y += 2; text('Totale', 149, y, { size: 13, bold: true, align: 'right' }); text(money(t.total), R, y, { size: 13, bold: true, align: 'right' }); y += 12;
  const notes = [q.notes, company.terms].filter(Boolean);
  for (const n of notes) { for (const l of wrap(n, R - L, 9)) { room(5); text(l, L, y, { size: 9, color: SOFT }); y += 4.5; } y += 3; }
  room(24); y += 6; text('Per accettazione (data e firma)', L, y, { size: 9, color: SOFT }); y += 12; d.setDrawColor(...SOFT); d.line(L, y, L + 70, y);
  const pages = d.getNumberOfPages();
  for (let p = 1; p <= pages; p++) { d.setPage(p); text(`${q.number}  ·  pagina ${p} di ${pages}`, R, 288, { size: 8, color: SOFT, align: 'right' }); }
  return d.output('blob');
}
