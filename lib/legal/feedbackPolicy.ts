export type PlusBenefit = 'research'|'health'|'time'|'people'|'learning';
export type PriceInterest = 'yes'|'maybe'|'no'|'skip';
export const BENEFITS: ReadonlyArray<{id:PlusBenefit; title:string; description:string;icon:string}> = [
  {id:'research',title:'Deeper Coach & useful resources',description:'Compare real guides, people and opportunities',icon:'✦'},
  {id:'health',title:'Fitness & wellness connections',description:'More relevant tools with your permission',icon:'♥'},
  {id:'time',title:'Less planning, more doing',description:'Smarter scheduling, meals and coordination',icon:'◷'},
  {id:'people',title:'Real-world connections',description:'Learn, collaborate and get help from people',icon:'◇'},
  {id:'learning',title:'Learning, projects & experiences',description:'Find classes, specialists and useful equipment',icon:'✧'},
];
export function validChoices(input:readonly string[]): input is PlusBenefit[] {
  return input.length>=1 && input.length<=2 && new Set(input).size===input.length &&
    input.every(v=>BENEFITS.some(x=>x.id===v));
}
export function validPriceInterest(v:string):v is PriceInterest{return ['yes','maybe','no','skip'].includes(v);}
