import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../src/js/model.js';

test('importi in formato italiano', () => {
  assert.equal(m.parseMoney('1.234,56'), 123456);
  assert.equal(m.parseMoney('1.500'), 150000);
  assert.equal(m.parseMoney('1500.5'), 150050);
  assert.equal(m.parseMoney('€ 99'), 9900);
  assert.ok(Number.isNaN(m.parseMoney('abc')));
  assert.equal(m.parseMoney(m.moneyInput(123456)), 123456);
});
test('totali preventivo con sconto e più aliquote', () => {
  const t = m.quoteTotals({ discount: 10, items: [{ qty: 2, price: 10000, vat: 22 }, { qty: 1, price: 5000, vat: 10 }] });
  assert.deepEqual([t.gross, t.discount, t.net, t.tax, t.total], [25000, 2500, 22500, 3960 + 450, 26910]);
  assert.equal(t.vat.reduce((a, v) => a + v.base, 0), t.net);
});
test('gli scaglioni IVA sommano sempre all’imponibile', () => {
  for (let i = 0; i < 300; i++) {
    const items = Array.from({ length: 5 }, () => ({ qty: Math.round(Math.random() * 1000) / 100, price: Math.round(Math.random() * 99999), vat: m.VAT_RATES[Math.floor(Math.random() * 5)] }));
    const t = m.quoteTotals({ discount: Math.round(Math.random() * 100), items });
    assert.equal(t.vat.reduce((a, v) => a + v.base, 0), t.net);
    assert.equal(t.net + t.tax, t.total);
  }
});
test('numerazione preventivi', () => {
  assert.equal(m.nextQuoteNumber(null, 2026, 'PREV').last, 'PREV-2026-001');
  assert.equal(m.nextQuoteNumber({ year: 2026, n: 9 }, 2026).last, '2026-010');
  assert.equal(m.nextQuoteNumber({ year: 2026, n: 9 }, 2027).last, '2027-001');
  assert.equal(m.nextQuoteNumber({ year: 2027, n: 2 }, 2026).last, '2027-003');
});
test('CSV: andata e ritorno, formule neutralizzate', () => {
  const rows = [['Nome', 'Telefono', 'Note'], ['Rossi; "Mario"', '+39 333', 'riga1\nriga2'], ['=HYPERLINK("x")', '', '']];
  const csv = m.toCsv(rows);
  assert.ok(csv.includes("'=HYPERLINK") && csv.includes("'+39 333"));
  assert.deepEqual(m.parseCsv(csv), rows);
});
test('import contatti da CSV', () => {
  const [a, b] = m.contactsFromCsv(m.parseCsv('Nome,Cognome,E-mail,Telefono,Stato\nAnna,Verdi,a@b.it,333,Cliente\n,,solo@mail.it,,'));
  assert.equal(a.name, 'Anna Verdi'); assert.equal(a.status, 'cliente'); assert.equal(a.email, 'a@b.it');
  assert.equal(b.name, 'solo@mail.it'); assert.equal(b.status, 'lead');
});
test('password', () => {
  assert.ok(m.passwordProblem('Corta1'));
  assert.ok(m.passwordProblem('tuttominuscolo1'));
  assert.ok(m.passwordProblem('Francesco2026x', 'francesco@x.it'));
  assert.equal(m.passwordProblem('Cavallo7batteria-graffetta', 'a@b.it'), '');
});
test('date e trattative senza prossimo passo', () => {
  assert.equal(m.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(m.daysBetween('2026-03-28', '2026-03-30'), 2);
  assert.equal(m.monthlySales([{ date: '2026-12-02', amount: 5 }], '2026-12-26').at(-1).total, 5);
  const r = m.dealsWithoutNextStep([{ id: '1', stage: 'nuova' }, { id: '2', stage: 'nuova' }, { id: '3', stage: 'vinta' }], [{ dealId: '1', done: false }, { dealId: '2', done: true }]);
  assert.deepEqual(r.map(d => d.id), ['2']);
});
