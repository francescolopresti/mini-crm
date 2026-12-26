// Accesso, registrazione, verifica email, creazione azienda o ingresso con invito.
import * as api from './backend.js';
import { h, btn, form, toast } from './ui.js';
import { passwordProblem, emailOk, MIN_PASSWORD } from './model.js';

const INVITE = 'minicrm:invite';
export const pendingInvite = () => localStorage.getItem(INVITE) || '';
export const setPendingInvite = c => (c ? localStorage.setItem(INVITE, c) : localStorage.removeItem(INVITE));

// Controllo su Have I Been Pwned: escono solo i primi 5 caratteri dell'hash, mai la password.
export async function isBreached(p) {
  try {
    const d = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(p)));
    const hex = [...d].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const r = await fetch('https://api.pwnedpasswords.com/range/' + hex.slice(0, 5), { headers: { 'Add-Padding': 'true' }, signal: AbortSignal.timeout(5000), referrerPolicy: 'no-referrer', credentials: 'omit' });
    if (!r.ok) return false;
    return (await r.text()).split('\n').some(l => { const [s, n] = l.trim().split(':'); return s === hex.slice(5) && Number(n) > 0; });
  } catch { return false; } // servizio non raggiungibile: restano validi gli altri requisiti
}
export async function checkNewPassword(p, p2, email) {
  const bad = passwordProblem(p, email);
  if (bad) return bad;
  if (p !== p2) return 'Le due password non coincidono.';
  if (await isBreached(p)) return 'Questa password compare in violazioni di dati note. Scegline un’altra.';
  return '';
}

const frame = (title, lead, ...body) => h('main.auth', null,
  h('section.auth-card', null, h('img', { src: 'icons/logo.svg', alt: '', width: 44, height: 44 }), h('h1', null, title), lead && h('p.lead', null, lead), body));
const link = (label, onclick) => h('button.link', { type: 'button', onclick }, label);
const attempt = async (fn, ok) => { try { await fn(); return ok; } catch (e) { return api.errorText(e); } };

export function authScreen(root, mode = pendingInvite() ? 'signup' : 'login') {
  const go = m => authScreen(root, m);
  if (mode === 'login') {
    const f = form({
      fields: [
        { k: 'email', label: 'Email', type: 'email', required: true, autocomplete: 'username' },
        { k: 'password', label: 'Password', type: 'password', required: true, autocomplete: 'current-password' },
        { k: 'trusted', label: 'Resta connesso su questo dispositivo', type: 'check', hint: 'Solo su telefoni e PC tuoi: tiene una copia dei dati per lavorare anche senza rete.' },
      ], submit: 'Accedi', onSubmit: v => attempt(() => api.signIn(v.email.toLowerCase(), v.password, v.trusted)),
    });
    root.replaceChildren(frame('Mini CRM', 'Contatti, trattative e preventivi in un posto solo.', f.el, h('p.alt', null, link('Password dimenticata?', () => go('reset'))), h('p.alt', null, 'Non hai un account? ', link('Registrati', () => go('signup')))));
  } else if (mode === 'signup') {
    const f = form({
      fields: [
        { k: 'name', label: 'Nome e cognome', required: true, max: 100, autocomplete: 'name' },
        { k: 'email', label: 'Email', type: 'email', required: true, autocomplete: 'username' },
        { k: 'password', label: 'Password', type: 'password', required: true, autocomplete: 'new-password', hint: `Almeno ${MIN_PASSWORD} caratteri, con maiuscole, minuscole e numeri.` },
        { k: 'again', label: 'Ripeti la password', type: 'password', required: true, autocomplete: 'new-password' },
      ], submit: 'Crea account', onSubmit: async (v, a) => {
        const email = v.email.toLowerCase();
        if (!emailOk(email)) return a.fail('Indirizzo email non valido.', 'email');
        const bad = await checkNewPassword(v.password, v.again, email);
        if (bad) return a.fail(bad, 'password');
        return attempt(() => api.signUp(v.name, email, v.password));
      },
    });
    root.replaceChildren(frame('Crea il tuo account', pendingInvite() ? 'Usa la stessa email a cui è stato intestato l’invito.' : null, f.el, h('p.alt', null, 'Hai già un account? ', link('Accedi', () => go('login')))));
  } else {
    const f = form({
      fields: [{ k: 'email', label: 'Email', type: 'email', required: true, autocomplete: 'username' }], submit: 'Invia il link',
      onSubmit: async v => {
        try { await api.resetPassword(v.email.toLowerCase()); } catch (e) { if (e.code !== 'auth/user-not-found') return api.errorText(e); }
        root.replaceChildren(frame('Controlla la posta', 'Se esiste un account con questa email, riceverai un link per scegliere una nuova password. Guarda anche nello spam.', btn('Torna all’accesso', () => go('login'), { kind: 'primary' })));
      },
    });
    root.replaceChildren(frame('Nuova password', 'Ti mandiamo un link per reimpostarla.', f.el, h('p.alt', null, link('Torna all’accesso', () => go('login')))));
  }
}

export function verifyScreen(root, user, onVerified, onOut) {
  const check = async quiet => {
    try { const u = await api.refreshUser(); if (u.verified) { clearInterval(t); onVerified(u); } else if (!quiet) toast('Email non ancora confermata. Apri il link che ti abbiamo mandato.', true); }
    catch (e) { if (!quiet) toast(api.errorText(e), true); }
  };
  const t = setInterval(() => (root.querySelector('.auth') ? !document.hidden && check(true) : clearInterval(t)), 6000);
  root.replaceChildren(frame('Conferma la tua email', `Abbiamo mandato un link a ${user.email}. Aprilo per attivare l’account: senza conferma i dati restano inaccessibili.`,
    btn('Ho confermato', () => check(false), { kind: 'primary' }),
    h('p.alt', null, link('Invia di nuovo', async () => toast(await attempt(api.resendVerification, 'Email inviata.')))),
    h('p.alt', null, link('Esci', onOut))));
}

export function onboardingScreen(root, user, onReady, onOut) {
  const f = form({ fields: [{ k: 'name', label: 'Nome dell’azienda', required: true, max: 160, autocomplete: 'organization' }], submit: 'Crea azienda', onSubmit: async v => { try { onReady(await api.createCompany(v.name)); } catch (e) { return api.errorText(e); } } });
  const j = form({ fields: [{ k: 'code', label: 'Codice invito', required: true, max: 64 }], values: { code: pendingInvite() }, submit: 'Entra con l’invito', onSubmit: async v => {
    if (!/^[A-Za-z0-9]{8,40}$/.test(v.code)) return 'Codice non valido.';
    try { const id = await api.acceptInvite(v.code); setPendingInvite(''); onReady(id); } catch (e) { return e.code === 'permission-denied' ? api.errorText({ code: 'crm/no-invite' }) : api.errorText(e); }
  } });
  const a = [h('h2', null, 'Crea una nuova azienda'), f.el], b = [h('h2', null, 'Entra in un’azienda esistente'), h('p.lead', null, `L’invito deve essere intestato a ${user.email}.`), j.el];
  root.replaceChildren(frame(`Ciao ${user.name.split(' ')[0]}`, 'Ultimo passo.', ...(pendingInvite() ? [b, h('hr'), a] : [a, h('hr'), b]), h('p.alt', null, link('Esci', onOut))));
}
