/** V25: explicit, URL-backed starting points for a few common intents.
 * This is a curated catalog, not a live listing or link-availability check.
 * Subjects are classified ON DEVICE; never send a private goal to a search provider by default. */
import type { ResourceKind } from './resourceMatch';
export type ResourceTheme = 'color'|'service'|'repair'|'guitar'|'fitness-beginner'|'fitness-performance'|'career'|'personal'|'general';
export type SpecificResource = {
  id:string; title:string; organization:string; url:string; summary:string;
  why:string; check:string; kind:ResourceKind; origin:'curated'|'web-search';
  publishedAt?:string; retrievedAt?:string;
};
export function detectResourceTheme(subject:string):ResourceTheme {
  const t=subject.toLowerCase().slice(0,350);
  // Check discreet family/health-related contexts before generic categories.
  if (/\b(funeral|burial|bereave|grief|memorial|death|deceased|obituary|cremat|casket)\b/.test(t)) return 'personal';
  if (/\b(colou?r\s*(?:theory|wheel|harmony|palette|mixing)|complementary colou?rs|primary and secondary colors)\b/.test(t)) return 'color';
  if (/\b(volunteer|community service|serve others|food pantry|charity|nonprofit)\b/.test(t)) return 'service';
  if (/\b(transmission|truck|car |automotive|engine|brake|vehicle|restore|repair|mechanic)\b/.test(t)) return 'repair';
  if (/\b(guitar|ukulele|chord|fingerpick|strumming)\b/.test(t)) return 'guitar';
  if (/\b(5k|5 k|run|running|jog|walk|fitness|workout|exercise)\b/.test(t))
    return /\b(faster|pace|improve time|personal best|pr |speed|race time|performance|advanced)\b/.test(t) ? 'fitness-performance' : 'fitness-beginner';
  if (/\b(apprentice|job|career|internship|trade school)\b/.test(t)) return 'career';
  return 'general';
}
const catalog: Partial<Record<ResourceTheme, SpecificResource[]>> = {
 color:[
  {id:'adobe-wheel',title:'Interactive Color Wheel',organization:'Adobe Color',url:'https://color.adobe.com/create/color-wheel',summary:'Explore color harmonies and build palettes interactively.',why:'Try combinations on a working wheel before drawing or painting your own.',check:'A digital color palette is not the same as mixing physical pigments.',kind:'knowledge',origin:'curated'},
  {id:'canva-wheel',title:'Color Wheel Basics',organization:'Canva Design School',url:'https://www.canva.com/design-school/lessons/color-wheel-basics/',summary:'Beginner lesson on primary, secondary and tertiary colors.',why:'A short starting lesson can make drawing your own color wheel easier.',check:'Check whether the site requires a free sign-in for interactive lessons.',kind:'knowledge',origin:'curated'},
  {id:'adobe-color-lesson',title:'Explore the Basics of Color Theory',organization:'Adobe Learn',url:'https://www.adobe.com/learn/illustrator/paths/graphic-design-foundational-skills/illustrator/series/graphic-design/color/illustrator/in-app/explore-the-basics-of-color-theory',summary:'Illustrated introduction to color relationships in graphic design.',why:'Helpful after the first wheel when you want to apply colors intentionally.',check:'Some activities may use Adobe software.',kind:'knowledge',origin:'curated'},
 ],
 service:[
  {id:'justserve',title:'Find Volunteer Opportunities',organization:'JustServe',url:'https://www.justserve.org/',summary:'Search service projects by area and interest.',why:'A directory to explore genuine projects and contact organizers.',check:'Verify the project date, location, eligibility and registration directly.',kind:'opportunities',origin:'curated'},
 ],
 repair:[
  {id:'ifixit-auto',title:'Car and Truck Repair Guides',organization:'iFixit',url:'https://www.ifixit.com/Device/Car_and_Truck',summary:'Browse community repair guides for cars and trucks.',why:'Find a relevant guide before deciding whether to work yourself or seek a technician.',check:'Confirm exact year, make, model, component and safety precautions; guide coverage varies.',kind:'knowledge',origin:'curated'},
  {id:'nhtsa-recalls',title:'Check Vehicle Safety Recalls',organization:'NHTSA',url:'https://www.nhtsa.gov/recalls',summary:'Official U.S. vehicle recall lookup.',why:'Useful safety check when planning repair work.',check:'Recall information does not replace diagnostics or a repair manual.',kind:'knowledge',origin:'curated'},
 ],
 guitar:[
  {id:'justin-guitar',title:'Free Beginner Guitar Course',organization:'JustinGuitar',url:'https://www.justinguitar.com/signup/free-beginner-course',summary:'Structured guitar lessons for beginners.',why:'Follow guided lessons instead of guessing what to practice next.',check:'May require account registration; verify the course fits your level.',kind:'knowledge',origin:'curated'},
 ],
 'fitness-beginner':[
  {id:'nhs-couch5k',title:'Couch to 5K Running Plan',organization:'NHS',url:'https://www.nhs.uk/better-health/get-active/get-running-with-couch-to-5k/couch-to-5k-running-plan/',summary:'Free beginner walk/run progression.',why:'A starting framework if you are new to running and want to build gradually.',check:'Designed for beginners; not an advanced race-time plan. Follow appropriate health guidance.',kind:'knowledge',origin:'curated'},
 ],
 career:[
  {id:'us-apprenticeships',title:'Apprenticeship Job Finder',organization:'Apprenticeship.gov',url:'https://www.apprenticeship.gov/apprenticeship-job-finder',summary:'U.S. apprenticeship listings and linked application paths.',why:'A concrete place to examine apprenticeship opportunities.',check:'Confirm posting dates, qualifications and application details with employers.',kind:'opportunities',origin:'curated'},
 ],
 personal:[
  {id:'ftc-funeral',title:'Understanding Your Funeral Planning Rights',organization:'U.S. Federal Trade Commission',url:'https://consumer.ftc.gov/articles/ftc-funeral-rule',summary:'Consumer guidance on itemized prices and choosing funeral services.',why:'Can help with a practical decision without imposing a timer or extra task.',check:'U.S. federal guidance; state rules and individual circumstances may vary.',kind:'knowledge',origin:'curated'},
  {id:'ftc-funeral-checklist',title:'Funeral Costs and Pricing Checklist',organization:'U.S. Federal Trade Commission',url:'https://consumer.ftc.gov/articles/funeral-costs-pricing-checklist',summary:'Questions and pricing considerations when speaking with a provider.',why:'Provides an optional reference for comparing services and costs.',check:'Only use what is relevant. Confirm any prices directly with the provider.',kind:'knowledge',origin:'curated'},
 ],
};
export const curatedResources = (theme:ResourceTheme):SpecificResource[] => catalog[theme] ?? [];
export function safeSearchSeed(theme:ResourceTheme,kind:ResourceKind='knowledge'):string {
  const labels:Record<ResourceTheme,string>={
    color:'color theory beginner interactive color wheel guide',
    service:'volunteer opportunities community service organizations',
    repair:'vehicle repair guide transmission automotive safety',
    guitar:'beginner guitar lessons chord practice',
    'fitness-beginner':'beginner walk run 5k plan',
    'fitness-performance':'experienced 5k pacing training guide',
    career:'apprenticeship training opportunities',
    personal:'FTC funeral planning consumer guide',
    general:'beginner how to guide',
  };
  const variations:Partial<Record<ResourceKind,string>>={
    places:'local classes services places',organizations:'organizations directory',
    opportunities:'available opportunities programs', experts:'qualified instructors mentors',
    peers:'beginner groups communities',supplies:'equipment supplies guide',
  };
  return `${labels[theme]}${kind==='knowledge'?'':` ${variations[kind]||''}`}`.slice(0,140);
}
