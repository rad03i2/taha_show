// Local roster and permissions. No network transport or credentials.
import * as S from './store.js';
import { uid } from './util.js';
export const cfg = () => S.syncState().cfg;
export const user = () => cfg()?.user;
export const gateRequired = () => false;
export const loading = gateRequired;
export const isManager = () => user()?.role === 'manager';
export const can = k => isManager() || (k !== 'mgr' && user()?.perms?.[k] !== false);
export const status = () => ({ state:'ok', connected:false, busy:false });
export const onStatus = () => () => {};
export const start = () => {};
export const syncNow = () => S.flush();
export const roster = S.roster;
export const teamList = roster;
export const loadTeam = roster;
export const loadRoster = roster;

export async function createSupervisor({ username, display, perms }) {
  if (!display || !username || roster().some(u=>u.username===username)) throw Error('تحقّق من الاسم واسم المستخدم');
  const u = {id:uid(), username, display, active:true, role:'supervisor', perms};
  roster().push(u);
  S.upsertProfile({id:u.id,name:display,role:u.role});
}
export async function updateUser(id, patch) {
  const u = roster().find(a=>a.id===id && a.role==='supervisor');
  if (!u || patch.password) throw Error('حسابات العرض محلية بلا كلمة مرور');
  Object.assign(u, patch);
  S.setSetting('teamUpdatedAt', Date.now());
  S.upsertProfile({id,name:u.display,role:u.role});
}
export async function userDelete(id) {
  const i=roster().findIndex(u=>u.id===id && u.role==='supervisor');
  if(i>=0){ roster().splice(i,1); S.upd('profiles',id,{deleted:true}); }
}
async function unavailable(){ throw Error('هذه العملية غير متاحة في نسخة العرض المحلية'); }
export { unavailable as login, unavailable as logout, unavailable as setup, unavailable as rotatePassword, unavailable as workspaceReset };
