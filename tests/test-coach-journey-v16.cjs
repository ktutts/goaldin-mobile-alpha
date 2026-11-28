const fs = require('fs');
const assert = require('assert');
const path = require('path');
const root = path.resolve(__dirname, '..');
const coach = fs.readFileSync(path.join(root, 'supabase/functions/goal-coach/index.ts'), 'utf8');
const detail = fs.readFileSync(path.join(root, 'app/goal/[id].tsx'), 'utf8');
for (const phrase of [
  'A first 3 km run may be a significant capability milestone',
  'Finishing all metalwork may be a major restoration milestone',
  'never make every action sound life-changing',
  'NEVER promise a shirt, money, prize',
  'Only compare pace, distance, heart rate',
  'Use milestoneReached:true and proposedMove:null ONLY',
  'The user must review and approve the suggested Move.'
]) assert(coach.includes(phrase), 'Missing prompt guard: ' + phrase);
assert(detail.includes('ASK COACH WHAT’S NEXT →'), 'Main CTA should offer continuation');
assert(detail.includes('ACTUALLY REACHED THIS MILESTONE? REVIEW IT (OPTIONAL) →'), 'Explicit human milestone review required');
assert(detail.includes('onPress={() => {\n                  if (nextPending)'), 'Main CTA should choose Move or Coach');
assert(!detail.includes("{pathReadyForReview ? 'REVIEW MILESTONE →' : 'OPEN CURRENT MOVE →'}"), 'Old review-first CTA remains');
assert(detail.includes('Recorded a Path Stone:'), 'Action feedback should acknowledge a real stone');
console.log('PASS V16: Coach recognition, real milestone safeguards, continuing Path CTA, no invented prizes');
