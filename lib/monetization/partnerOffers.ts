/** GOAL'D IN — partner referral safety policy (V26).
 * No affiliate links are active until a real contract AND app/mobile usage approval exist.
 * Organic resource ranking is not changed by whether a provider pays a commission.
 */
export type ResourceTheme = 'color'|'service'|'repair'|'guitar'|'fitness-beginner'|'fitness-performance'|'career'|'personal'|'general';
export type ClientPlatform = 'android'|'ios'|'web';
export type PartnerOffer = {
  id:string;
  title:string;
  merchant:string;
  summary:string;
  why:string;
  theme:ResourceTheme;
  destinationUrl:string;
  approvedHost:string;
  approvedPlatforms:ClientPlatform[];
  approvedForMobileApps:boolean;
  partnerAgreementActive:boolean;
  termsReviewedAt:string;
  expiresOn?:string;
  isAffiliate:true;
};
// Deliberately empty: an LLC does not automatically qualify for an affiliate program.
// Populate ONLY after the specific partner has accepted GOAL'D IN and authorized
// mobile-app links, and legal/compliance review of referral terms is completed.
export const APPROVED_PARTNER_OFFERS:readonly PartnerOffer[] = [];

export function sensitiveCommercialContext(subject:string):boolean {
  // Conservative local exclusion; no goal text is transmitted to a merchant.
  return /\b(funeral|bereavement|grief|death|died|mourning|diagnos(?:is|ed)|disease|cancer|suicide|mental health|medication|pregnancy|abuse|addiction|bankrupt|debt crisis)\b/i.test(subject);
}

export const AFFILIATE_DISCLOSURE = 'Paid referral: GOAL\'D IN may earn a commission if you buy through this link, at no additional cost to you.';

function parseHttps(raw:string):URL|null {
  try {
    const url=new URL(raw);
    const host=url.hostname.toLowerCase();
    if(url.protocol!=='https:'||url.username||url.password||!host.includes('.')||host.endsWith('.local')||host==='localhost'||/^[0-9.]+$/.test(host))return null;
    return url;
  } catch {return null;}
}
function cleanHost(host:string):string {
  return host.trim().toLowerCase().replace(/^www\./,'');
}
export function eligiblePartnerOffers(theme:ResourceTheme,platform:ClientPlatform,now:string,offers:readonly PartnerOffer[]=APPROVED_PARTNER_OFFERS):PartnerOffer[]{
  // The private planning theme NEVER triggers commercial recommendations.
  if(theme==='personal')return [];
  const today=now.slice(0,10);
  const seen=new Set<string>();
  return offers.filter(o=>{
    const url=parseHttps(o.destinationUrl);
    if(!url||o.theme!==theme||!o.partnerAgreementActive||!o.approvedForMobileApps||!o.approvedPlatforms.includes(platform)||!/^\d{4}-\d{2}-\d{2}$/.test(o.termsReviewedAt)||o.termsReviewedAt>today)return false;
    if(o.expiresOn&&o.expiresOn<today)return false;
    if(!o.title.trim()||!o.why.trim()||!o.summary.trim()||!o.merchant.trim())return false;
    if(cleanHost(url.hostname)!==cleanHost(o.approvedHost))return false;
    if(seen.has(o.id))return false;
    seen.add(o.id);return true;
  }).slice(0,3);
}
/** Organic matching MUST be performed independently; commissions cannot raise rank. */
export function organicFirst<T>(organic:readonly T[], paid:readonly T[]):T[]{
  return [...organic,...paid];
}
