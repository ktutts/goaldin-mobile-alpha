/** V25 resource search policy. Only explicitly submitted search terms reach Tavily.
 * Never label a web search result "verified", "available" or "matched". */
export const themes=['color','service','repair','guitar','fitness-beginner','fitness-performance','career','personal','general'] as const;
export const kinds=['knowledge','places','organizations','opportunities','experts','peers','supplies'] as const;
export type Theme=typeof themes[number];
export type Kind=typeof kinds[number];
export const isTheme=(x:unknown):x is Theme=>typeof x==='string' && (themes as readonly string[]).includes(x);
export const isKind=(x:unknown):x is Kind=>typeof x==='string' && (kinds as readonly string[]).includes(x);
export function validSearchTerms(text:unknown):string | null {
 if(typeof text!=='string')return null;
 const q=text.trim().replace(/\s+/g,' ');
 if(q.length<5||q.length>160||/[\n\r<>]/.test(text)||/\b\d{3}-?\d{2}-?\d{4}\b/.test(q))return null;
 if(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(q))return null;
 return q;
}
export function trustedHttps(raw:unknown):string|null {
 if(typeof raw!=='string'||raw.length>1600)return null;
 try {
  const u=new URL(raw);
  const host=u.hostname.toLowerCase();
  if(u.protocol!=='https:'||u.username||u.password||!host.includes('.')||host==='localhost'||host.endsWith('.local')||/^\d+\.\d+\.\d+\.\d+$/.test(host)||host.includes(':'))return null;
  return u.href;
 }catch{return null;}
}
export type SearchCard={title:string;organization:string;url:string;summary:string;why:string;check:string;retrievedAt:string;publishedAt?:string};
const cap=(v:unknown,n:number)=>typeof v==='string'?v.trim().slice(0,n):'';
const reasons:Record<Kind,string>={
 knowledge:'Review the instructions and compare them with your Current Move.',
 places:'Check whether this location or service is appropriate and accessible.',
 organizations:'See what the organization offers and whether you can participate.',
 opportunities:'Check the specific requirements before considering a commitment.',
 experts:'Review experience and credentials before contacting anyone.',
 peers:'Explore the community rules; no GOAL’D IN user has been matched.',
 supplies:'Check what is genuinely required before buying or borrowing.',
};
export function sanitizeWebResults(data:unknown,kind:Kind, now:string):SearchCard[]{
 const rows=Array.isArray((data as any)?.results)?(data as any).results:[];
 const seen=new Set<string>(),perHost=new Map<string,number>();
 return rows.slice(0,12).flatMap((v:any)=>{
  const url=trustedHttps(v?.url),title=cap(v?.title,140);
  if(!url||!title||seen.has(url))return [];
  const host=new URL(url).hostname.replace(/^www\./,'');
  if((perHost.get(host)||0)>=2)return [];
  seen.add(url);perHost.set(host,(perHost.get(host)||0)+1);
  const published=cap(v?.published_date,24);
  return [{title,organization:host,url,summary:cap(v?.content,320),why:reasons[kind],
    check:kind==='experts'?'Verify qualifications, identity, pricing, and appropriate safeguards directly.':
      kind==='opportunities'?'Confirm actual dates, eligibility, registration and availability with the provider.':
      'Check source credibility, accuracy, relevance and current conditions on the original site.',
    retrievedAt:now,...(/^\d{4}-\d\d-\d\d/.test(published)?{publishedAt:published}:{})}];
 }).slice(0,4);
}
