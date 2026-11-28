// V23 source regression — pure fit policy + UI/server wiring, no network writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const paths = [
  'lib/volunteerFit.ts','lib/volunteerFitCoach.ts','components/VolunteerFitExplorer.tsx',
  'lib/discoveryCoach.ts','lib/discoveryGoal.ts','app/discover.tsx',
  'app/goal/[id].tsx','supabase/functions/goal-coach/index.ts',
];
for (const filename of paths) {
  const content = read(filename);
  const tree = ts.createSourceFile(filename, content, ts.ScriptTarget.Latest, true,
    filename.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  assert.equal(tree.parseDiagnostics.length,0,`${filename}: ${tree.parseDiagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')).join(', ')}`);
}
// Load only side-effect-free fit code into VM, without RN, database or APIs.
const output = ts.transpileModule(read('lib/volunteerFit.ts'), { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText;
const mockModule = { exports: {} };
vm.runInNewContext(output, { module: mockModule, exports: mockModule.exports, encodeURIComponent }, { timeout: 1500 });
const fit = mockModule.exports;
const pref = (change={}) => ({...fit.DEFAULT_VOLUNTEER_PREFERENCES,...change});
assert.equal(fit.VOLUNTEER_PATHS.length,6);
assert.equal(fit.suggestVolunteerPaths(pref({motivation:'skills',setting:'remote'}))[0].id,'remote');
assert.equal(fit.suggestVolunteerPaths(pref({motivation:'skills',setting:'local'}))[0].id,'repair');
assert.equal(fit.suggestVolunteerPaths(pref({motivation:'people',schedule:'regular',setting:'local',company:'solo'}))[0].id,'mentoring');
assert.equal(fit.suggestVolunteerPaths(pref({motivation:'people',schedule:'once',setting:'local'})).length,3);
assert.equal(fit.suggestVolunteerPaths(pref(),99).length,6);
assert.equal(fit.justServeBrowseUrl(), 'https://www.justserve.org/projects');
assert.equal(fit.justServeBrowseUrl('Springfield, MO'), 'https://www.justserve.org/projects?location=Springfield%2C%20MO');
assert.equal(fit.justServeBrowseUrl('  '), 'https://www.justserve.org/projects');
assert.equal(fit.justServeBrowseUrl('Austin & Round Rock'), 'https://www.justserve.org/projects?location=Austin%20%26%20Round%20Rock');
for (const path of fit.VOLUNTEER_PATHS) {
  assert.match(fit.volunteerFitReason(path, pref()),/./);
  assert.match(path.checks,/confirm|check/i);
  const { discovery, experience } = fit.volunteerDiscoveryPlan(path);
  assert.equal(discovery.verification,'curated_idea');
  assert.equal(discovery.category,'HELP');
  assert.equal(experience.steps.length,4);
  assert.equal(experience.resourceLinks.length,1);
  assert.equal(experience.resourceLinks[0].kind,'directory');
  assert.equal(experience.resourceLinks[0].url,'https://www.justserve.org/projects');
  assert.match(experience.steps.join(' '),/After participating/);
  assert.doesNotMatch(JSON.stringify(experience),/you (have )?volunteered|you registered|confirmed project/i);
}
const screen=read('app/discover.tsx');
assert.match(screen,/VolunteerFitExplorer/);
assert.match(screen,/key: 'HELP'/);
assert.match(screen,/onMakeGoal=\{\(idea, prepared\)/);
assert.match(screen,/override\?\.experience \|\| experience/);
const component=read('components/VolunteerFitExplorer.tsx');
assert.match(component,/Linking\.openURL\(justServeBrowseUrl\(preferences\.setting === 'remote' \? '' : place\)\)/);
assert.match(component,/selectedId === path\.id &&/);
assert.match(component,/ASK COACH WHY THIS FITS/);
assert.match(component,/MAKE EXPLORING THIS A GOAL/);
assert.match(component,/location isn't guessed, saved, or sent to Coach/i);
assert.doesNotMatch(component,/Geolocation|expo-location|navigator\.geolocation/);
const coachClient=read('lib/volunteerFitCoach.ts');
assert.match(coachClient,/mode: 'volunteer-fit'/);
assert.doesNotMatch(coachClient,/place|city|location|journal|privateWhy/);
const edge=read('supabase/functions/goal-coach/index.ts');
const start=edge.indexOf("mode === 'volunteer-fit'");
const end=edge.indexOf("mode === 'discovery-followup'",start);
assert(start>0 && end>start);
const branch=edge.slice(start,end);
assert.match(branch,/db\.auth\.getUser/);
assert.match(branch,/status: 401/);
assert.match(branch,/Object\.prototype\.hasOwnProperty\.call\(pathNames/);
assert.match(branch,/no\s+live\s+feed|no\s+browsing|No browsing/i);
assert.doesNotMatch(branch,/\.from\(|\.insert\(|\.update\(/);
assert.match(read('lib/discoveryGoal.ts'),/resourceLinks: Array\.isArray/);
assert.match(read('lib/discoveryGoal.ts'),/www\\.justserve\\.org/);
assert.match(read('app/goal/[id].tsx'),/discoveryContext\.experience\.resourceLinks/);
assert.match(read('app/goal/[id].tsx'),/REAL-WORLD RESOURCES/);
// Execute the actual persisted-context normalizer to ensure vetted links
// survive, while arbitrary third-party URL injection does not.
const goalModule = { exports: {} };
const goalOutput = ts.transpileModule(read('lib/discoveryGoal.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
vm.runInNewContext(goalOutput, {
  module: goalModule, exports: goalModule.exports,
  require: () => ({}), console,
}, { timeout: 1500 });
const normalize = goalModule.exports.normalizeDiscoveryGoalContext;
const samplePlan = fit.volunteerDiscoveryPlan(fit.VOLUNTEER_PATHS[0]);
const snapshot = normalize({ version: 1, title: samplePlan.discovery.title,
  idea: samplePlan.discovery.idea, whyYou: samplePlan.discovery.whyYou,
  category: 'HELP', experience: samplePlan.experience });
assert(snapshot);
assert.equal(snapshot.experience.resourceLinks[0].url, fit.JUSTSERVE_DIRECTORY);
const altered = normalize({ version: 1, title: 'test', experience: {
  ...samplePlan.experience,
  resourceLinks: [{ title:'Fake', url:'https://not-justserve.org/projects',kind:'directory' },
    { title:'Safe', url:'https://www.justserve.org/projects',kind:'directory' }],
} });
assert.equal(altered.experience.resourceLinks.length,1);
assert.equal(altered.experience.resourceLinks[0].title,'Safe');

console.log('V23 volunteer Discovery: policy, privacy, source attribution, goal continuity and TSX syntax PASS');
