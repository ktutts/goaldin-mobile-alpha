/** V24: offline relevance hints, NOT live business/expert/peer discovery. */
export type IntentKind = 'goal' | 'move' | 'priority' | 'todo' | 'idea';
export type ResourceKind = 'knowledge' | 'places' | 'organizations' | 'opportunities' | 'experts' | 'peers' | 'supplies';
export type ResourceOption = { id: ResourceKind; title: string; why: string; verify: string; query: string; channel: 'maps' | 'web' | 'justserve'; };
export type Topic = 'service' | 'repair' | 'learning' | 'fitness' | 'career' | 'personal' | 'general';
const definitions: Record<ResourceKind, {title:string;why:string;verify:string;channel:'maps'|'web'|'justserve'}> = {
  knowledge:{title:'How-to knowledge', why:'Compare clear steps, examples, and common mistakes before trying it.',verify:'Check author, date, safety and applicability.',channel:'web'},
  places:{title:'Places and local services', why:'Explore local places or services that could help with the next step.',verify:'Check location, hours, credentials, costs and availability.',channel:'maps'},
  organizations:{title:'Organizations and groups', why:'Look for established groups that support this kind of activity.',verify:'Confirm legitimacy, membership requirements and current programs.',channel:'web'},
  opportunities:{title:'Opportunities and events', why:'Explore ways to participate rather than just read about the topic.',verify:'Confirm actual dates, eligibility, openings and how to register.',channel:'web'},
  experts:{title:'Experienced people', why:'Look for a qualified person who can teach, advise or do the work.',verify:'Verify credentials, experience, pricing and any safeguarding needs.',channel:'web'},
  peers:{title:'People learning too', why:'Find a relevant group of fellow starters to learn alongside.',verify:'Check group rules and safety; no member is matched or contacted here.',channel:'web'},
  supplies:{title:'Tools and materials', why:'Identify what is actually needed before buying or borrowing.',verify:'Check compatibility, safety, availability and real cost.',channel:'web'},
};
const queryByTopic: Record<Topic, Record<ResourceKind,string>> = {
  service:{knowledge:'volunteering beginner guide',places:'volunteer opportunities',organizations:'community service nonprofits',opportunities:'JustServe volunteer opportunities',experts:'nonprofit volunteer coordinator',peers:'community volunteering groups',supplies:'volunteering supplies checklist'},
  repair:{knowledge:'DIY repair safety beginner guide',places:'repair shops near me',organizations:'community maker spaces repair',opportunities:'hands on automotive classes workshops',experts:'qualified automotive repair specialist',peers:'beginner restoration community forum',supplies:'automotive repair tools checklist'},
  learning:{knowledge:'beginner learning resources',places:'community classes near me',organizations:'local continuing education programs',opportunities:'free beginner workshops',experts:'qualified instructors near me',peers:'beginner study groups',supplies:'beginner learning equipment checklist'},
  fitness:{knowledge:'safe beginner exercise guidance',places:'community recreation centers',organizations:'local walking running groups',opportunities:'community fitness events',experts:'certified fitness trainers',peers:'beginner running walking clubs',supplies:'beginner activity equipment'},
  career:{knowledge:'career development skill guide',places:'career centers near me',organizations:'workforce development organizations',opportunities:'local apprenticeship programs',experts:'career mentors professional networks',peers:'entry level career networking groups',supplies:'career learning resources'},
  personal:{knowledge:'planning a difficult family conversation',places:'local professional planning services',organizations:'community support organizations',opportunities:'local family support resources',experts:'qualified local professional advice',peers:'moderated support communities',supplies:'planning documents checklist'},
  general:{knowledge:'beginner how to guides',places:'relevant local services',organizations:'local community groups',opportunities:'community activities and opportunities',experts:'experienced local professionals',peers:'beginner interest groups',supplies:'beginner supplies and equipment'},
};
const topForTopic: Record<Topic,ResourceKind[]> = {
  service:['opportunities','organizations','peers','knowledge','experts','places','supplies'],
  repair:['knowledge','experts','supplies','places','peers','organizations','opportunities'],
  learning:['knowledge','experts','peers','places','opportunities','organizations','supplies'],
  fitness:['knowledge','peers','places','experts','opportunities','supplies','organizations'],
  career:['opportunities','experts','organizations','peers','knowledge','places','supplies'],
  personal:['knowledge','experts','organizations','places','peers','supplies','opportunities'],
  general:['knowledge','places','experts','organizations','opportunities','peers','supplies'],
};
export function classifyTopic(text: string): Topic {
  const t = text.toLowerCase().slice(0,600);
  if (/\b(funeral|burial|bereave|grief|death|deceased|obituary|memorial|family dispute|family member)\b/.test(t)) return 'personal';
  if (/\b(volunteer|charity|nonprofit|food pantry|serve others|help my community|community service)\b/.test(t)) return 'service';
  if (/\b(truck|car|transmission|engine|restore|garage|auto|vehicle|brake|repair|fix|mechanic)\b/.test(t)) return 'repair';
  if (/\b(run|5k|walk|exercise|workout|gym|train|fitness|hike)\b/.test(t)) return 'fitness';
  if (/\b(job|career|interview|apprentice|resume|business|workplace)\b/.test(t)) return 'career';
  if (/\b(guitar|piano|learn|lesson|class|course|study|practice|skill)\b/.test(t)) return 'learning';
  return 'general';
}
export function resourceOptions(subject: string, kind: IntentKind = 'idea', limit = 3): ResourceOption[] {
  const topic = classifyTopic(subject);
  const order = topForTopic[topic];
  const validLimit = Math.min(7,Math.max(0,Math.trunc(limit)));
  return order.slice(0,validLimit).map(id => {
    const base = definitions[id];
    return { id, title:base.title, why:base.why,verify:base.verify,
      query:queryByTopic[topic][id],
      channel: topic === 'service' && id === 'opportunities' ? 'justserve' : base.channel };
  });
}
export function suggestedTopic(subject: string): Topic { return classifyTopic(subject); }
export function directoryUrl(option: ResourceOption, userQuery: string): string {
  // A query reaches a third party ONLY after the person taps "Search externally".
  // Never inject a private goal/note into a URL without an explicit user-entered query.
  if (option.channel === 'justserve') return 'https://www.justserve.org/';
  const query = (userQuery.trim() || option.query).slice(0,180);
  return option.channel === 'maps'
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
    : `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}
export function validResourceUrl(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length > 1600 || !/^https:\/\/[^\s/?#]+(?:[/?#][^\s]*)?$/i.test(trimmed)) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' || !url.hostname.includes('.') || url.username || url.password) return null;
    return url.toString();
  } catch { return null; }
}
