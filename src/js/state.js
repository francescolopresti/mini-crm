import * as api from './backend.js';
import { toast } from './ui.js';
export const S = { user: null, cid: null, company: null, members: [], contacts: [], deals: [], quotes: [], tasks: [], sales: [], ready: false, sync: { pending: false, cached: false } };
export const COLLS = ['members', 'contacts', 'deals', 'quotes', 'tasks', 'sales'];
export const me = () => S.members.find(m => m.id === S.user?.uid);
export const canWrite = () => ['admin', 'editor'].includes(me()?.role);
export const isAdmin = () => me()?.role === 'admin';
export const isOwner = () => S.company?.ownerId === S.user?.uid;
export const find = (c, id) => S[c].find(x => x.id === id);
export const contactName = id => find('contacts', id)?.name || 'Contatto eliminato';
export const memberName = id => find('members', id)?.name || '';

// Scrittura ottimistica: l'interfaccia si aggiorna subito, anche offline; se il server rifiuta, avvisa.
export function put(coll, id, data, label, action) {
  const r = api.save(S.cid, coll, id, data, label, action);
  r.done.catch(e => toast(api.errorText(e), true));
  return r.id;
}
export async function del(coll, id, label) {
  try { await api.remove(S.cid, coll, id, label); toast('Eliminato'); return true; } catch (e) { toast(api.errorText(e), true); return false; }
}
