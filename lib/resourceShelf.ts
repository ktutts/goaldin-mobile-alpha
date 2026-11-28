import AsyncStorage from '@react-native-async-storage/async-storage';
import { validResourceUrl, type IntentKind, type ResourceKind } from './resourceMatch';
/** Device-local, account-scoped bookmarks. Do not put goal text, sensitive notes,
 * health data or Circle identities in saved resource metadata. No cloud sync. */
export type ResourceBookmark = {
  id: string; title: string; url: string; kind: ResourceKind;
  source: 'directory-search' | 'user-link' | 'curated' | 'web-result'; contextKind: IntentKind;
  goalId?: string; savedAt: string;
};
export type QuickIntent = { id: string; kind: 'priority' | 'todo'; text: string; createdAt: string; done: boolean };
const key = (userId: string, kind: string) => `goaldin-v24-${kind}-${userId}`;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2,10)}`;
export async function loadBookmarks(userId: string): Promise<ResourceBookmark[]> {
  if (!userId) return [];
  const raw = await AsyncStorage.getItem(key(userId,'bookmarks'));
  let parsed: unknown; try { parsed = JSON.parse(raw || '[]'); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((v):v is ResourceBookmark => !!v && typeof v === 'object'
    && typeof v.title === 'string' && typeof v.id === 'string'
    && typeof v.url === 'string' && !!validResourceUrl(v.url)).slice(0,60);
}
export async function addBookmark(userId:string, data:Omit<ResourceBookmark,'id'|'savedAt'>): Promise<ResourceBookmark[]> {
  if (!userId) throw new Error('Sign in to save resources.');
  const url = validResourceUrl(data.url);
  if (!url || !data.title.trim()) throw new Error('Enter a title and a secure https:// link.');
  const items = await loadBookmarks(userId);
  if (items.some(r => r.url === url && r.goalId === data.goalId)) return items;
  const next:ResourceBookmark[] = [{...data,title:data.title.trim().slice(0,100),url,
    goalId:data.goalId || undefined,id:newId(),savedAt:new Date().toISOString()},...items].slice(0,60);
  await AsyncStorage.setItem(key(userId,'bookmarks'),JSON.stringify(next));
  return next;
}
export async function removeBookmark(userId:string,id:string):Promise<ResourceBookmark[]> {
  const next=(await loadBookmarks(userId)).filter(v=>v.id!==id);
  await AsyncStorage.setItem(key(userId,'bookmarks'),JSON.stringify(next));
  return next;
}
export async function loadQuickIntents(userId:string):Promise<QuickIntent[]> {
  if (!userId) return [];
  let parsed:unknown;try{parsed=JSON.parse(await AsyncStorage.getItem(key(userId,'quick-intents'))||'[]');}catch{return [];}
  return Array.isArray(parsed)?parsed.filter((x):x is QuickIntent=>!!x && typeof x.id==='string' && typeof x.text==='string' && ['priority','todo'].includes(x.kind)).slice(0,40):[];
}
export async function saveQuickIntent(userId:string,kind:'priority'|'todo',text:string):Promise<QuickIntent[]> {
  if (!userId) throw new Error('Sign in to save this item.');
  const value=text.trim().slice(0,220);
  if(!value) throw new Error('Write a priority or task first.');
  const previous=await loadQuickIntents(userId);
  const next:QuickIntent[]=[{id:newId(),kind,text:value,createdAt:new Date().toISOString(),done:false},...previous].slice(0,40);
  await AsyncStorage.setItem(key(userId,'quick-intents'),JSON.stringify(next));return next;
}
export async function changeQuickIntent(userId:string,id:string,done:boolean):Promise<QuickIntent[]> {
  const previous=await loadQuickIntents(userId);
  const next=previous.map(v=>v.id===id?{...v,done}:v);
  await AsyncStorage.setItem(key(userId,'quick-intents'),JSON.stringify(next));return next;
}
export async function removeQuickIntent(userId:string,id:string):Promise<QuickIntent[]> {
  const next=(await loadQuickIntents(userId)).filter(v=>v.id!==id);
  await AsyncStorage.setItem(key(userId,'quick-intents'),JSON.stringify(next));return next;
}
