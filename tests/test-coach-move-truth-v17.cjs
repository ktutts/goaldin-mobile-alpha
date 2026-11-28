const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const ts = require('typescript');
const path = require('path');
const root = path.resolve(__dirname, '..');
const workspace = fs.readFileSync(path.join(root, 'app/goal/milestone/[milestoneId].tsx'), 'utf8');
const coach = fs.readFileSync(path.join(root, 'supabase/functions/goal-coach/index.ts'), 'utf8');
const first = workspace.indexOf('function isPlanningMove(');
const end = workspace.indexOf('export default function MilestoneWorkspace()', first);
assert(first !== -1 && end > first, 'Missing completion-label helpers');
const compiledHelpers = ts.transpileModule(workspace.slice(first, end), {compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText;
const helpers = vm.runInNewContext(`${compiledHelpers}\n({isPlanningMove,getNextMoveCompletionLabel})`);
for (const title of [
 'Choose a running session that suits my current ability',
 'Define the finish line',
 'Select a training day',
 'Review my running experience',
 'Pick a target distance',
 'Plan my workout'
]) {
 assert.strictEqual(helpers.isPlanningMove(title), true, `${title} should be planning`);
 assert.strictEqual(helpers.getNextMoveCompletionLabel(title), '✓ PLANNING MOVE COMPLETE', `${title} incorrectly claims a run`);
}
for (const title of ['Run 3 kilometers at a comfortable effort', 'Go for a run', 'Jog for 20 minutes']) {
 assert.strictEqual(helpers.isPlanningMove(title), false, `${title} should be a physical move`);
 assert.strictEqual(helpers.getNextMoveCompletionLabel(title), '✓ RUN COMPLETE', `${title} did not get RUN label`);
}
assert.strictEqual(helpers.getNextMoveCompletionLabel('Sanding the left fender'), '✓ COMPLETE CURRENT MOVE');
assert(workspace.includes('This is a planning decision.'), 'Planning distinction missing from UI');
assert(workspace.includes('No run, distance, or milestone has been recorded.'), 'Planning stone feedback missing');
assert(workspace.includes("'Yes, decision made'"), 'Planning confirmation missing');
assert(workspace.includes('do NOT suggest another goal/date/session-selection questionnaire.'), 'Client continuation guard missing');
assert(coach.includes('ACTION OVER REPEATED SETUP'), 'Coach instruction for actual action missing');
assert(coach.includes('Those are planning decisions, not workouts.'), 'Coach distinction missing');
assert(coach.includes('NEVER promise a shirt, money, prize'), 'Existing V16 honest reward safeguard missing');
console.log('PASS V17: planning vs physical Move labels, confirm semantics, continuation prompt, existing reward guard');
