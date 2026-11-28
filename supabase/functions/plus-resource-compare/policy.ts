/** V29: narrow, consented PLUS comparison of public resources (not private goals). */
export type ComparisonResource = {
  url: string;
  title: string;
  organization: string;
  summary: string;
  check: string;
};
export type ComparisonInput = { theme: string; resources: ComparisonResource[] };
export type ComparisonOption = {
  url: string;
  fit: string;
  tradeoff: string;
  verify: string;
  nextAction: string;
};
export type ComparisonReply = { overview: string; options: ComparisonOption[] };
const THEMES = new Set(['color','service','repair','guitar','fitness-beginner','fitness-performance','career','general']);
const cut = (v: unknown, max: number) => typeof v === 'string' ? v.trim().slice(0,max) : '';
const personal = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const forbidden = (s: string) => personal.test(s) || /\b(?:\+?1[-. ]?)?\(?\d{3}\)?[-. ]?\d{3}[-. ]?\d{4}\b/.test(s);
export function publicUrl(raw: unknown): string | null {
  const url = cut(raw,1600);
  if (!url || url.length > 1550) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase().replace(/\.$/,'');
    if (u.protocol !== 'https:' || u.username || u.password || !host.includes('.')
      || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')
      || host.endsWith('.test') || host.endsWith('.invalid') || host.endsWith('.example')
      || /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host) || host.startsWith('[')
      || host === '0.0.0.0') return null;
    return u.toString();
  } catch { return null; }
}
export function sanitizeComparisonInput(raw: unknown): ComparisonInput | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string,unknown>;
  if (typeof obj.theme !== 'string' || !THEMES.has(obj.theme) || !Array.isArray(obj.resources)
    || obj.resources.length < 2 || obj.resources.length > 3) return null;
  const resources: ComparisonResource[] = [];
  const seen = new Set<string>();
  for(const item of obj.resources) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const row = item as Record<string,unknown>;
    const url = publicUrl(row.url);
    const title = cut(row.title,140), organization = cut(row.organization,90), summary = cut(row.summary,320), check = cut(row.check,230);
    if (!url || !title || !summary || forbidden([title,organization,summary,check].join(' ')) || seen.has(url)) return null;
    seen.add(url);resources.push({url,title,organization,summary,check});
  }
  return {theme:obj.theme,resources};
}
export function normalizeComparison(raw: unknown, resources: readonly ComparisonResource[]): ComparisonReply | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj=raw as Record<string,unknown>;
  const overview=cut(obj.overview,500);
  if (!overview || !Array.isArray(obj.options) || obj.options.length !== resources.length) return null;
  const used = new Set<number>();
  const options:ComparisonOption[]=[];
  for(const item of obj.options){
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const row=item as Record<string,unknown>;
    const itemIndex = row.item;
    const fit=cut(row.fit,340),tradeoff=cut(row.tradeoff,300),verify=cut(row.verify,260),nextAction=cut(row.nextAction,270);
    if (typeof itemIndex !== 'number' || !Number.isInteger(itemIndex)
      || itemIndex < 1 || itemIndex > resources.length || used.has(itemIndex)
      || !fit || !tradeoff || !verify || !nextAction) return null;
    used.add(itemIndex); options.push({url:resources[itemIndex-1].url,fit,tradeoff,verify,nextAction});
  }
  return {overview,options};
}
