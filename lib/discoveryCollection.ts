// Private on-device collection. No points, sharing or goal completion on reveal/save.
export type DiscoverySnapshot = { title: string; body: string; detail: string };
export type SavedDiscovery = DiscoverySnapshot & { id: string; savedAt: string; experiencedAt?: string };
const clean = (s: string, max: number) => s.trim().slice(0,max);
export const discoveryCollectionKey = (userId: string) => `goaldin-discovery-collection-v1-${userId}`;
export function snapshotDiscovery(input: DiscoverySnapshot): DiscoverySnapshot {
  return {title:clean(input.title,180), body:clean(input.body,500), detail:clean(input.detail,1800)};
}
export function discoveryId(input: DiscoverySnapshot) {
  const s=snapshotDiscovery(input); return JSON.stringify([s.title.toLowerCase(),s.body,s.detail]);
}
export function parseCollection(raw: string | null): SavedDiscovery[] {
  if (!raw) return [];
  const rows: unknown=JSON.parse(raw);
  if (!Array.isArray(rows) || rows.some(r=>!r || typeof r.id!=='string'||typeof r.title!=='string'||typeof r.body!=='string'||typeof r.detail!=='string'||typeof r.savedAt!=='string'||(r.experiencedAt!==undefined&&typeof r.experiencedAt!=='string'))) throw Error('Could not read your saved Discoveries.');
  return rows;
}
export function saveDiscovery(rows: SavedDiscovery[], input: DiscoverySnapshot, now: string): SavedDiscovery[] {
  const id=discoveryId(input); if(rows.some(r=>r.id===id))return rows;
  return [{...snapshotDiscovery(input),id,savedAt:now},...rows];
}
export function markExperienced(rows: SavedDiscovery[], input: DiscoverySnapshot, now: string): SavedDiscovery[] {
  return saveDiscovery(rows,input,now).map(r=>r.id===discoveryId(input)&&!r.experiencedAt?{...r,experiencedAt:now}:r);
}
export function invitationText(title: string, code?: string) {
  const topic=clean(title.replace(/[\r\n]+/g,' '),180);
  return `Let's discover something together!\n${topic}\nWould you like to try this with me? We can choose a time together.\n\nGOAL'D IN — Discover more. Live more.\nhttps://mygoaldin.com`+(code?`\nAlready using GOAL'D IN? Open Circle → MY NETWORK → INVITE PEOPLE and enter my code ${code}. I'll approve your connection request.`:'');
}
