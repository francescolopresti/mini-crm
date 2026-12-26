// Prova le regole di sicurezza come farebbe un attaccante, contro l'emulatore ufficiale di Firestore.
import test, { before, after, beforeEach } from 'node:test';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp, Timestamp, setLogLevel } from 'firebase/firestore';
setLogLevel('silent');
let env;
const db = (uid, o = {}) => env.authenticatedContext(uid, { email: `${uid}@x.it`, email_verified: true, firebase: { sign_in_provider: 'password' }, ...o }).firestore();
const p = (d, ...s) => doc(d, 'companies', 'aurora', ...s);
const st = uid => ({ createdAt: serverTimestamp(), createdBy: uid, updatedAt: serverTimestamp(), updatedBy: uid });
const contact = o => ({ kind: 'persona', name: 'Giulia', company: '', role: '', email: '', phone: '', address: '', vat: '', status: 'lead', leadStage: 'nuovo', source: '', notes: '', marketing: false, ...o });
const deal = o => ({ title: 'Sito', contactId: 'k', value: 1000, stage: 'nuova', probability: 10, expected: '', notes: '', lostReason: '', closedOn: '', ...o });
const quote = o => ({ number: 'P-2026-001', title: '', contactId: 'k', dealId: '', date: '2026-01-01', validUntil: '', items: [{ desc: 'a', qty: 1, price: 1, vat: 22 }], discount: 0, status: 'bozza', notes: '', ...o });
const task = o => ({ title: 'Chiamare', type: 'chiamata', due: '2026-01-01', time: '', contactId: '', dealId: '', assignee: '', done: false, doneOn: '', notes: '', ...o });
const sale = o => ({ description: 'Sito', contactId: 'k', dealId: '', quoteId: '', date: '2026-01-01', amount: 1000, paid: false, notes: '', ...o });
const company = uid => ({ name: 'Aurora', vat: '', address: '', email: '', phone: '', quotePrefix: 'P', terms: '', ownerId: uid, createdAt: serverTimestamp() });
const member = (uid, role) => ({ role, name: uid, email: `${uid}@x.it`, joinedAt: serverTimestamp() });

before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-minicrm', firestore: { rules: await readFile('firestore.rules', 'utf8') } }); });
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c => {
    const d = c.firestore();
    await setDoc(p(d), { ...company('boss'), createdAt: Timestamp.now() });
    for (const [u, r] of [['boss', 'admin'], ['edo', 'editor'], ['vera', 'viewer'], ['ada', 'admin']]) await setDoc(p(d, 'members', u), member(u, r));
    await setDoc(p(d, 'contacts', 'k'), { ...contact(), createdAt: Timestamp.now(), createdBy: 'boss', updatedAt: Timestamp.now(), updatedBy: 'boss' });
    await setDoc(p(d, 'log', 'l'), { at: Timestamp.now(), uid: 'boss', name: 'b', action: 'a', entity: 'e', entityId: '', label: '' });
  });
});

test('chi non è membro non legge né scrive nulla', async () => {
  for (const d of [env.unauthenticatedContext().firestore(), db('ladro')]) {
    await assertFails(getDoc(p(d)));
    for (const c of ['contacts', 'deals', 'quotes', 'tasks', 'sales', 'members', 'invites', 'log']) await assertFails(getDocs(collection(p(d), c)));
    await assertFails(setDoc(p(d, 'contacts', 'z'), { ...contact(), ...st('ladro') }));
    await assertFails(getDocs(collection(d, 'companies')));
  }
});
test('email non verificata o altro metodo di accesso: bloccati anche se membri', async () => {
  await assertFails(getDoc(p(db('edo', { email_verified: false }), 'contacts', 'k')));
  await assertFails(getDoc(p(db('edo', { firebase: { sign_in_provider: 'anonymous' } }), 'contacts', 'k')));
  await assertSucceeds(getDoc(p(db('edo'), 'contacts', 'k')));
});
test('ruoli: sola lettura, operatore, amministratore', async () => {
  const v = db('vera'), e = db('edo'), a = db('ada');
  await assertSucceeds(getDocs(collection(p(v), 'contacts')));
  await assertFails(setDoc(p(v, 'contacts', 'z'), { ...contact(), ...st('vera') }));
  await assertSucceeds(setDoc(p(e, 'contacts', 'z'), { ...contact(), ...st('edo') }));
  await assertSucceeds(setDoc(p(e, 'deals', 'z'), { ...deal(), ...st('edo') }));
  await assertSucceeds(setDoc(p(e, 'tasks', 'z'), { ...task(), ...st('edo') }));
  await assertSucceeds(setDoc(p(e, 'sales', 'z'), { ...sale(), ...st('edo') }));
  await assertSucceeds(updateDoc(p(e, 'contacts', 'k'), { status: 'cliente', updatedAt: serverTimestamp(), updatedBy: 'edo' }));
  await assertFails(deleteDoc(p(e, 'contacts', 'k')));
  await assertSucceeds(deleteDoc(p(e, 'tasks', 'z')));
  await assertFails(getDocs(collection(p(e), 'log')));
  await assertFails(updateDoc(p(e), { name: 'Mia' }));
  await assertSucceeds(updateDoc(p(a), { name: 'Aurora 2' }));
  await assertSucceeds(deleteDoc(p(a, 'contacts', 'k')));
});
test('nessuno si alza il ruolo o tocca il titolare', async () => {
  await assertFails(updateDoc(p(db('edo'), 'members', 'edo'), { role: 'admin' }));
  await assertFails(updateDoc(p(db('edo'), 'members', 'vera'), { role: 'editor' }));
  await assertFails(updateDoc(p(db('ada'), 'members', 'boss'), { role: 'viewer' }));
  await assertFails(deleteDoc(p(db('ada'), 'members', 'boss')));
  await assertFails(updateDoc(p(db('ada')), { ownerId: 'ada' }));
  await assertFails(deleteDoc(p(db('ada'))));
  await assertFails(setDoc(p(db('ladro'), 'members', 'ladro'), member('ladro', 'admin')));
  await assertSucceeds(updateDoc(p(db('ada'), 'members', 'edo'), { role: 'viewer' }));
  await assertSucceeds(deleteDoc(p(db('edo'), 'members', 'edo')));
});
test('dati malformati o autori falsi rifiutati', async () => {
  const e = db('edo'), put = (c, x) => setDoc(p(e, c, 'z'), { ...x, ...st('edo') });
  await assertFails(put('contacts', contact({ name: '' })));
  await assertFails(put('contacts', contact({ notes: 'x'.repeat(5001) })));
  await assertFails(put('contacts', contact({ status: 'altro' })));
  await assertFails(put('contacts', { ...contact(), extra: 1 }));
  await assertFails(put('deals', deal({ value: -1 })));
  await assertFails(put('deals', deal({ value: 'tanto' })));
  await assertFails(put('sales', sale({ amount: 1.5 })));
  await assertFails(put('tasks', task({ due: 'domani' })));
  await assertFails(setDoc(p(e, 'contacts', 'z'), { ...contact(), ...st('boss') }));
  await assertFails(setDoc(p(e, 'contacts', 'z'), { ...contact(), ...st('edo'), createdAt: Timestamp.fromMillis(0) }));
  await assertFails(updateDoc(p(e, 'contacts', 'k'), { createdBy: 'edo', updatedAt: serverTimestamp(), updatedBy: 'edo' }));
});
test('registro: si aggiunge, non si altera', async () => {
  const e = db('edo'), row = uid => ({ at: serverTimestamp(), uid, name: 'e', action: 'x', entity: 'y', entityId: '', label: '' });
  await assertSucceeds(setDoc(p(e, 'log', 'n'), row('edo')));
  await assertFails(setDoc(p(e, 'log', 'n2'), row('boss')));
  await assertFails(updateDoc(p(db('boss'), 'log', 'l'), { label: 'altro' }));
  await assertFails(deleteDoc(p(db('boss'), 'log', 'l')));
});
test('numerazione preventivi: progressiva e senza doppioni', async () => {
  const e = db('edo');
  const mk = (id, n, num) => { const b = writeBatch(e); b.set(p(e, 'counters', 'quotes'), { year: 2026, n, last: num }); b.set(p(e, 'quotes', id), { ...quote({ number: num }), ...st('edo') }); return b.commit(); };
  await assertFails(setDoc(p(e, 'quotes', 'x'), { ...quote(), ...st('edo') }));
  await assertSucceeds(mk('q1', 1, 'P-2026-001'));
  await assertFails(setDoc(p(e, 'quotes', 'bis'), { ...quote(), ...st('edo') }));
  await assertFails(mk('q9', 9, 'P-2026-009'));
  await assertSucceeds(mk('q2', 2, 'P-2026-002'));
  await assertFails(updateDoc(p(e, 'quotes', 'q1'), { number: 'P-2026-077', updatedAt: serverTimestamp(), updatedBy: 'edo' }));
  await assertSucceeds(updateDoc(p(e, 'quotes', 'q1'), { status: 'inviato', updatedAt: serverTimestamp(), updatedBy: 'edo' }));
});
test('inviti: solo per l’email giusta, ruolo imposto, usa e getta, con scadenza', async () => {
  const a = db('ada'), inv = (o = {}) => ({ role: 'viewer', companyName: 'Aurora', createdBy: 'ada', expiresAt: Timestamp.fromMillis(Date.now() + 6 * 864e5), ...o });
  await assertFails(setDoc(p(db('edo'), 'invites', 'neo@x.it'), inv({ createdBy: 'edo' })));
  await assertFails(setDoc(p(a, 'invites', 'neo@x.it'), inv({ expiresAt: Timestamp.fromMillis(Date.now() + 90 * 864e5) })));
  await assertSucceeds(setDoc(p(a, 'invites', 'neo@x.it'), inv()));
  const join = (d, uid, role, burn = true) => { const b = writeBatch(d); b.set(p(d, 'members', uid), member(uid, role)); if (burn) b.delete(p(d, 'invites', `${uid}@x.it`)); b.set(doc(d, 'users', uid), { companyId: 'aurora' }); return b.commit(); };
  await assertFails(getDoc(p(db('ladro'), 'invites', 'neo@x.it')));
  await assertFails(join(db('ladro'), 'ladro', 'viewer', false));
  await assertFails(join(db('neo'), 'neo', 'admin'));
  await assertFails(join(db('neo'), 'neo', 'viewer', false));
  await assertFails(join(db('neo', { email_verified: false }), 'neo', 'viewer'));
  await assertSucceeds(join(db('neo'), 'neo', 'viewer'));
  await assertSucceeds(getDoc(p(db('neo'), 'contacts', 'k')));
  await env.withSecurityRulesDisabled(c => setDoc(p(c.firestore(), 'invites', 'tardi@x.it'), inv({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) })));
  await assertFails(join(db('tardi'), 'tardi', 'viewer'));
});
test('creazione ed eliminazione di una azienda', async () => {
  const n = db('nora'), c = (...s) => doc(n, 'companies', 'nuova', ...s);
  const b = writeBatch(n); b.set(c(), company('nora')); b.set(c('members', 'nora'), member('nora', 'admin')); b.set(doc(n, 'users', 'nora'), { companyId: 'nuova' });
  await assertSucceeds(b.commit());
  await assertFails(setDoc(doc(n, 'companies', 'sola'), company('nora')));
  await assertFails(setDoc(doc(n, 'users', 'edo'), { companyId: 'nuova' }));
  await assertSucceeds(setDoc(c('log', 'a'), { at: serverTimestamp(), uid: 'nora', name: 'n', action: 'x', entity: 'y', entityId: '', label: '' }));
  await assertSucceeds(deleteDoc(c()));
  await assertSucceeds(getDocs(collection(c(), 'log')));
  await assertSucceeds(deleteDoc(c('counters', 'quotes')));
  await assertSucceeds(deleteDoc(c('log', 'a')));
  await assertSucceeds(deleteDoc(c('members', 'nora')));
  await assertSucceeds(deleteDoc(doc(n, 'users', 'nora')));
});
test('importazione a blocchi di 20 contatti', async () => {
  const e = db('edo'), b = writeBatch(e);
  for (let i = 0; i < 20; i++) b.set(p(e, 'contacts', 'i' + i), { ...contact({ name: 'C' + i }), ...st('edo') });
  await assertSucceeds(b.commit());
});
