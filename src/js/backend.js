// Account (Firebase Auth) e dati in tempo reale (Firestore).
import { initializeApp } from 'firebase/app';
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, setPersistence, onAuthStateChanged,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile, sendEmailVerification, sendPasswordResetEmail,
  signOut as fbSignOut, reauthenticateWithCredential, EmailAuthProvider, updatePassword, deleteUser,
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache, terminate, clearIndexedDbPersistence,
  doc, collection, getDoc, getDocs, onSnapshot, writeBatch, runTransaction, serverTimestamp, Timestamp, query, orderBy, limit, deleteDoc,
} from 'firebase/firestore';
import { firebaseConfig } from './firebase-config.js';
import { nextQuoteNumber } from './model.js';
import { connectTest } from './emulator.js'; // vuoto nell'app pubblicata

const app = initializeApp(firebaseConfig);
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence] });
auth.languageCode = 'it';
connectTest(auth);
let db;
const TRUST = 'minicrm:trusted';
export const isTrusted = () => localStorage.getItem(TRUST) === '1';

// Su un dispositivo non personale i dati restano solo in memoria.
function openDb() {
  if (!db) { db = initializeFirestore(app, { localCache: isTrusted() ? persistentLocalCache({ tabManager: persistentMultipleTabManager() }) : memoryLocalCache() }); connectTest(null, db); }
  return db;
}
const wrap = u => u && { uid: u.uid, email: u.email, name: u.displayName || u.email, verified: u.emailVerified };

export const onUser = cb => onAuthStateChanged(auth, u => cb(wrap(u)));
async function persistence(trusted) {
  localStorage.setItem(TRUST, trusted ? '1' : '0');
  await setPersistence(auth, trusted ? indexedDBLocalPersistence : browserSessionPersistence);
}
export async function signIn(email, password, trusted) { await persistence(trusted); await signInWithEmailAndPassword(auth, email, password); }
export async function signUp(name, email, password) {
  await persistence(false);
  const c = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(c.user, { displayName: name });
  await sendEmailVerification(c.user);
  return wrap(c.user);
}
export const resendVerification = () => sendEmailVerification(auth.currentUser);
export async function refreshUser() {
  await auth.currentUser.reload();
  if (auth.currentUser.emailVerified) await auth.currentUser.getIdToken(true); // aggiorna email_verified nel token
  return wrap(auth.currentUser);
}
export const resetPassword = email => sendPasswordResetEmail(auth, email);
// All'uscita non resta alcun dato sul dispositivo.
export async function signOut() {
  await fbSignOut(auth);
  if (db) { await terminate(db); await clearIndexedDbPersistence(db).catch(() => {}); db = null; }
  localStorage.removeItem(TRUST);
}
export async function reauth(password) { await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, password)); }
export const changePassword = p => updatePassword(auth.currentUser, p);

// ---------- Azienda ----------
const me = () => auth.currentUser;
const path = (cid, ...p) => doc(openDb(), 'companies', cid, ...p);
const col = (cid, name) => collection(openDb(), 'companies', cid, name);
const userDoc = () => doc(openDb(), 'users', me().uid);

export async function myCompanyId() { const s = await getDoc(userDoc()); return s.exists() ? s.data().companyId : null; }

function logTo(batch, cid, action, entity, entityId, label) {
  batch.set(doc(col(cid, 'log')), { at: serverTimestamp(), uid: me().uid, name: (me().displayName || '').slice(0, 120), action, entity, entityId, label: String(label || '').slice(0, 200) });
}
export async function createCompany(name) {
  const ref = doc(collection(openDb(), 'companies'));
  const b = writeBatch(db);
  b.set(ref, { name, vat: '', address: '', email: me().email, phone: '', quotePrefix: 'PREV', terms: 'Pagamento a 30 giorni dalla data di accettazione.', ownerId: me().uid, createdAt: serverTimestamp() });
  b.set(path(ref.id, 'members', me().uid), { role: 'admin', name: (me().displayName || me().email).slice(0, 120), email: me().email, joinedAt: serverTimestamp() });
  b.set(userDoc(), { companyId: ref.id });
  await b.commit();
  return ref.id;
}
export async function acceptInvite(cid) {
  const inv = await getDoc(path(cid, 'invites', me().email));
  if (!inv.exists()) throw { code: 'crm/no-invite' };
  if (inv.data().expiresAt.toMillis() < Date.now()) throw { code: 'crm/invite-expired' };
  const b = writeBatch(db);
  b.set(path(cid, 'members', me().uid), { role: inv.data().role, name: (me().displayName || me().email).slice(0, 120), email: me().email, joinedAt: serverTimestamp() });
  b.delete(path(cid, 'invites', me().email));
  b.set(userDoc(), { companyId: cid });
  await b.commit();
  return cid;
}
const rows = s => s.docs.map(d => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id }));
export const watchCompany = (cid, cb, err) => onSnapshot(path(cid), s => cb(s.exists() ? { ...s.data(), id: cid } : null), err);
export const watch = (cid, name, cb, err) => onSnapshot(col(cid, name), s => cb(rows(s), s.metadata), err);
export const watchSync = (cid, cb) => onSnapshot(path(cid), { includeMetadataChanges: true }, s => cb({ pending: s.metadata.hasPendingWrites, cached: s.metadata.fromCache }), () => {});

export function save(cid, name, id, data, label, action) {
  const ref = id ? path(cid, name, id) : doc(col(cid, name));
  const b = writeBatch(openDb());
  const stamp = { updatedAt: serverTimestamp(), updatedBy: me().uid };
  if (id) b.update(ref, { ...data, ...stamp });
  else b.set(ref, { ...data, ...stamp, createdAt: serverTimestamp(), createdBy: me().uid });
  logTo(b, cid, action || (id ? 'modifica' : 'creazione'), name, ref.id, label);
  return { id: ref.id, done: b.commit() };
}
export async function remove(cid, name, id, label) {
  const b = writeBatch(openDb());
  b.delete(path(cid, name, id));
  logTo(b, cid, 'eliminazione', name, id, label);
  await b.commit();
}
export async function createQuote(cid, data, prefix) {
  const ref = doc(col(cid, 'quotes')), cref = path(cid, 'counters', 'quotes');
  const c = await runTransaction(openDb(), async tx => {
    const s = await tx.get(cref);
    const next = nextQuoteNumber(s.exists() ? s.data() : null, new Date().getFullYear(), prefix);
    tx.set(cref, next);
    tx.set(ref, { ...data, number: next.last, createdAt: serverTimestamp(), createdBy: me().uid, updatedAt: serverTimestamp(), updatedBy: me().uid });
    logTo(tx, cid, 'creazione', 'quotes', ref.id, next.last);
    return next;
  });
  return { id: ref.id, number: c.last };
}
export async function importContacts(cid, list, progress) {
  for (let i = 0; i < list.length; i += 20) {
    const b = writeBatch(openDb());
    for (const c of list.slice(i, i + 20)) b.set(doc(col(cid, 'contacts')), { ...c, createdAt: serverTimestamp(), createdBy: me().uid, updatedAt: serverTimestamp(), updatedBy: me().uid });
    await b.commit();
    progress(Math.min(i + 20, list.length));
  }
  await logEvent(cid, 'importazione', 'contacts', '', `${list.length} contatti`);
}
export async function logEvent(cid, action, entity, id, label) { const b = writeBatch(openDb()); logTo(b, cid, action, entity, id, label); await b.commit(); }
export async function updateCompany(cid, data) { const b = writeBatch(openDb()); b.update(path(cid), data); logTo(b, cid, 'modifica', 'azienda', cid, data.name); await b.commit(); }

// ---------- Colleghi ----------
export async function invite(cid, companyName, email, role) {
  const b = writeBatch(openDb());
  b.set(path(cid, 'invites', email), { role, companyName, createdBy: me().uid, expiresAt: Timestamp.fromMillis(Date.now() + 7 * 864e5) });
  logTo(b, cid, 'invito', 'colleghi', email, role);
  await b.commit();
}
export async function revokeInvite(cid, email) { const b = writeBatch(openDb()); b.delete(path(cid, 'invites', email)); logTo(b, cid, 'invito revocato', 'colleghi', email, ''); await b.commit(); }
export async function setRole(cid, m, role) { const b = writeBatch(openDb()); b.update(path(cid, 'members', m.id), { role }); logTo(b, cid, 'cambio ruolo', 'colleghi', m.id, `${m.name}: ${role}`); await b.commit(); }
export async function removeMember(cid, m) { const b = writeBatch(openDb()); b.delete(path(cid, 'members', m.id)); logTo(b, cid, 'rimozione', 'colleghi', m.id, m.name); await b.commit(); }
export const watchLog = (cid, cb, err) => onSnapshot(query(col(cid, 'log'), orderBy('at', 'desc'), limit(100)), s => cb(rows(s)), err);

// ---------- Cancellazione account (e, per il titolare, dell'azienda) ----------
async function wipe(cid, name, keep) {
  for (;;) {
    const s = await getDocs(query(col(cid, name), limit(201)));
    const ds = s.docs.filter(d => d.id !== keep).slice(0, 20 * 10);
    if (!ds.length) return;
    for (let i = 0; i < ds.length; i += 20) { const b = writeBatch(db); ds.slice(i, i + 20).forEach(d => b.delete(d.ref)); await b.commit(); }
  }
}
export async function deleteAccount(cid, owner) {
  if (cid && owner) {
    for (const n of ['tasks', 'quotes', 'sales', 'deals', 'contacts', 'invites']) await wipe(cid, n);
    if ((await getDoc(path(cid)).catch(() => null))?.exists()) await deleteDoc(path(cid));
    await deleteDoc(path(cid, 'counters', 'quotes'));
    await wipe(cid, 'log');
    await wipe(cid, 'members', me().uid);
  }
  if (cid) await deleteDoc(path(cid, 'members', me().uid));
  await deleteDoc(userDoc());
  const u = me();
  if (db) { await terminate(db); await clearIndexedDbPersistence(db).catch(() => {}); db = null; }
  await deleteUser(u);
  localStorage.removeItem(TRUST);
}
export const leaveCompany = async cid => { await deleteDoc(path(cid, 'members', me().uid)); await deleteDoc(userDoc()); };

const ERR = {
  'auth/invalid-email': 'Indirizzo email non valido.', 'auth/user-not-found': 'Email o password errati.', 'auth/wrong-password': 'Email o password errati.',
  'auth/invalid-credential': 'Email o password errati.', 'auth/user-disabled': 'Questo account è disattivato.',
  'auth/email-already-in-use': 'Non è possibile registrarsi con questa email. Se hai già un account, accedi o reimposta la password.',
  'auth/weak-password': 'La password non rispetta i requisiti.', 'auth/password-does-not-meet-requirements': 'La password non rispetta i requisiti di sicurezza.',
  'auth/too-many-requests': 'Troppi tentativi. Riprova tra qualche minuto.', 'auth/network-request-failed': 'Connessione assente. Controlla la rete.',
  'auth/requires-recent-login': 'Per sicurezza esci, rientra e riprova.', 'permission-denied': 'Operazione non consentita dal tuo ruolo.',
  unavailable: 'Connessione assente. Riprova quando sei online.', 'resource-exhausted': 'Limite giornaliero gratuito raggiunto. Riprova domani.',
  'crm/no-invite': 'Nessun invito valido per la tua email con questo codice.', 'crm/invite-expired': 'Invito scaduto: chiedine uno nuovo.',
};
export const errorText = e => ERR[e?.code] || ERR[String(e?.code || '').replace(/^firestore\//, '')] || 'Qualcosa non ha funzionato. Riprova.';
