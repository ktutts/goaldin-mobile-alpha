// V53: curated, offline ideas. No model calls, inferred sensitive interests or location claims.
export type Interest = 'outdoors'|'creative'|'food'|'people'|'movement';
export type DiscoveryCard = { id:string; interest:Interest; direction:'GO'|'BUILD'|'LEARN'|'DO'|'HELP'|'CONNECT'|'MOVE'; title:string; body:string; detail:string; steps:readonly string[]; time:string; cost:string; search:string };
export const interests:readonly {id:Interest;label:string}[]=[{id:'outdoors',label:'Outdoors'},{id:'creative',label:'Make & learn'},{id:'food',label:'Cooking'},{id:'people',label:'Connect & help'},{id:'movement',label:'Move'}];
export const cards:readonly DiscoveryCard[]=[
 {id:'trail',interest:'outdoors',direction:'GO',title:'Explore a new trail',body:'Find a little adventure close to home.',detail:'Choose a public walking route that suits your ability and the conditions.',steps:['Find a public trail and check access.','Choose a distance that feels comfortable.','Bring water and invite someone if you like.'],time:'30–60 min',cost:'Look for free access',search:'public walking trails'},
 {id:'nature',interest:'outdoors',direction:'GO',title:'Take a nature photo walk',body:'Notice something you usually walk past.',detail:'Try a short walk with your camera or phone in a familiar public place.',steps:['Choose a safe public route.','Look for three interesting details.','Keep a favorite photo for yourself.'],time:'15–30 min',cost:'Free with what you have',search:'public gardens parks'},
 {id:'make',interest:'creative',direction:'BUILD',title:'Make a simple wooden keepsake',body:'Enjoy creating something with your hands.',detail:'Try an approachable woodworking project using prepared materials or a beginner class.',steps:['Choose a small beginner project.','Check tools and safety instructions or ask for help.','Set aside time to try the first step.'],time:'30–60 min',cost:'Materials may cost extra',search:'beginner woodworking classes'},
 {id:'learn',interest:'creative',direction:'LEARN',title:'Learn a few chords',body:'Try making music, one small step at a time.',detail:'Explore a beginner music lesson using an instrument you have or can borrow.',steps:['Choose an instrument or beginner lesson.','Practice a few notes at your own pace.','Ask a friend to show you a favorite tune.'],time:'15–30 min',cost:'Free lessons available',search:'beginner music lessons'},
 {id:'dinner',interest:'food',direction:'DO',title:'Make a colorful family dinner',body:'Create something delicious to share.',detail:'Pick a meal that fits your household’s tastes, budget and available time.',steps:['Choose a recipe everyone can enjoy.','Check ingredients and dietary needs.','Make it together or save leftovers.'],time:'20–45 min',cost:'Depends on ingredients',search:'easy family dinner recipes'},
 {id:'recipe',interest:'food',direction:'DO',title:'Try a new homemade recipe',body:'Discover a flavor you have never made before.',detail:'Choose a simple recipe that uses ingredients you already have where possible.',steps:['Choose one recipe.','Check ingredients and safe cooking instructions.','Taste it and keep notes if you like it.'],time:'20–45 min',cost:'Depends on ingredients',search:'simple homemade recipes'},
 {id:'help',interest:'people',direction:'HELP',title:'Lend a hand in your community',body:'Find a small way to make a difference.',detail:'Explore a local organization or someone you know who has requested help.',steps:['Find a cause or a specific request.','Confirm what help is welcome and any requirements.','Offer a time that works for you.'],time:'Choose your time',cost:'Look for free options',search:'local volunteer opportunities'},
 {id:'friend',interest:'people',direction:'CONNECT',title:'Reconnect over a walk',body:'Make a little time for someone you care about.',detail:'Invite someone you know to a casual walk or conversation, with no pressure to accept.',steps:['Choose someone you would enjoy seeing.','Suggest a public place and a time.','Let them choose whether to join.'],time:'15–30 min',cost:'Free with no travel cost',search:'public parks walking paths'},
 {id:'move',interest:'movement',direction:'MOVE',title:'Move at your own pace',body:'Try an approachable activity that feels right today.',detail:'Choose comfortable movement based on your own ability and how you feel.',steps:['Choose walking or another familiar activity.','Start gently and adjust to how you feel.','Stop if you feel unwell or have concerning symptoms.'],time:'5–20 min',cost:'Free with what you have',search:'beginner friendly walking routes'},
];
export type ExperienceSignal={title:string;experiencedAt?:string};
export type HandItem={card:DiscoveryCard;slot:'match'|'adjacent'|'different';why:string};
const neighbors:Record<Interest,Interest[]>={outdoors:['movement','people'],creative:['food','people'],food:['creative','people'],people:['outdoors','creative'],movement:['outdoors','people']};
export function buildDiscoveryHand(preference:Interest|null, history:readonly ExperienceSignal[], hidden:readonly string[]=[]):HandItem[]{
 const scores:Record<Interest,number>={outdoors:0,creative:0,food:0,people:0,movement:0};
 const seen=new Set<string>();const done=new Set<string>();
 for(const c of cards){const matches=history.filter(h=>h.title.trim().toLowerCase()===c.title.toLowerCase());if(matches.length){seen.add(c.id);const experienced=matches.some(h=>!!h.experiencedAt);scores[c.interest]+=experienced?5:2;if(experienced)done.add(c.id);}}
 const ranked=interests.map(i=>i.id).sort((a,b)=>scores[b]-scores[a]);
 const match=preference??ranked[0];const personalized=!!preference||scores[match]>0;
 const available=cards.filter(c=>!hidden.includes(c.id));
 const result:HandItem[]=[];
 function pick(slot:HandItem['slot'], order:readonly Interest[], why:(c:DiscoveryCard)=>string){
  const pool=available.filter(c=>!result.some(r=>r.card.interest===c.interest));
  const c=[...pool].sort((a,b)=>order.indexOf(a.interest)-order.indexOf(b.interest)||Number(done.has(a.id))-Number(done.has(b.id))||Number(seen.has(a.id))-Number(seen.has(b.id)))[0];
  if(c)result.push({card:c,slot,why:why(c)});
 }
 const ordered=(front:readonly Interest[])=>[...new Set([...front,...ranked])];
 pick('match',ordered([match]),c=>c.interest===match&&personalized?(preference?'Based on the direction you chose.':'Based on your saved or experienced curated ideas.'):'A starting idea to explore — not a prediction about you.');
 const actual=result[0]?.card.interest??match;
 pick('adjacent',ordered(neighbors[actual]),c=>neighbors[actual].includes(c.interest)?'Another way to explore a related interest.':'Another direction to consider.');
 const different=ranked.filter(i=>!neighbors[actual].includes(i)&&i!==actual).sort((a,b)=>scores[a]-scores[b]);
 pick('different',ordered(different),()=> 'A different direction, to keep discovery open.');
 return result;
}
