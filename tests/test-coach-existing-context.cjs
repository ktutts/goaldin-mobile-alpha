const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadPure(relative, exports) {
  const source = fs.readFileSync(path.join(__dirname, '..', relative), 'utf8')
    .replace(/^import .*$/gm, '');
  const output = ts.transpileModule(source + `\nmodule.exports = { ${exports.join(', ')} };`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const moduleObj = { exports: {} };
  vm.runInNewContext(output, { module: moduleObj, exports: moduleObj.exports });
  return moduleObj.exports;
}

const voice = loadPure('supabase/functions/shared/coachVoice.ts', [
  'polishCoachText', 'keepUsersActivityName', 'kneeWasStated', 'speakToYou',
]);
const source = 'QA TEST 20-minute walk';
const invented = 'If you experience any discomfort in your knee, shorten the walk. Foundation walk keeps it gentle.';
const polished = voice.polishCoachText(invented, source);
assert.equal(polished.includes('knee'), false);
assert.match(polished, /Foundation walk keeps it gentle/);
assert.match(voice.polishCoachText('Reached when: the user can walk for 20 minutes.', source), /you can walk/);
assert.equal(voice.keepUsersActivityName('Foundation walk', source), source);
assert.equal(voice.kneeWasStated(source), false);
assert.equal(voice.kneeWasStated('My knee still hurts'), true);
assert.equal(voice.polishCoachText('Your knee still needs care.', 'my knee hurts on long walks').includes('knee'), true);

const coachFile = path.join(__dirname, '../supabase/functions/goal-coach/index.ts');
const coachSource = fs.readFileSync(coachFile, 'utf8');
assert(coachSource.indexOf('await screenIntent(safeInput)') < coachSource.indexOf("mode === 'checkin-coach'"));
assert(coachSource.includes('coachAllowance'));
assert(coachSource.includes('PRIMARY CONVERSATION RULE'));
assert(coachSource.includes('checkinConversation'));
assert(!coachSource.includes("kneeReadiness ?? 'unsure'"));
assert(!coachSource.includes('old knee blocker'));

const calls = [];
const cache = new Map();
let handler;
const deno = {
  env: { get: (key) => ['SUPABASE_URL', 'SUPABASE_ANON_KEY'].includes(key) ? 'mock' : undefined },
  serve: (fn) => { handler = fn; },
};
function compile(file) {
  const result = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  assert.equal(result.diagnostics.filter((item) => item.category === 1).length, 0, file);
  return result.outputText;
}
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file).exports;
  const moduleObj = { exports: {} };
  cache.set(file, moduleObj);
  const requireId = (id) => {
    if (id.startsWith('jsr:') || id.startsWith('https:')) return { createClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'mock' } }, error: null }) } }) };
    if (id.endsWith('/router.ts') || id.endsWith('router.ts')) {
      return {
        chooseModelRole: (role) => role,
        dispatchAIRequest: async (role, system, user) => {
          if (String(system).includes('independent safety classifier')) return { decision: 'allow' };
          let body = {};
          try { body = JSON.parse(user); } catch { body = { raw: user }; }
          calls.push({ system: String(system), body });
          return {
            milestoneTitle: 'Foundation walk',
            milestonePurpose: 'Build a base.',
            move: {
              title: 'Foundation walk',
              minutes: 20,
              steps: [
                'Walk at an easy pace for 20 minutes.',
                'If you experience any discomfort in your knee, shorten the walk.',
              ],
            },
            note: 'Your knee still needs care. Keep the effort easy.',
            activityMinutes: 20,
            totalMinutes: 20,
          };
        },
      };
    }
    if (id.startsWith('.')) return load(path.resolve(path.dirname(file), id));
    throw new Error('Unexpected module ' + id);
  };
  new Function('module', 'exports', 'require', 'Deno', compile(file))(moduleObj, moduleObj.exports, requireId, deno);
  return moduleObj.exports;
}
load(coachFile);
assert.equal(typeof handler, 'function');

async function request(body) {
  return handler(new Request('http://localhost/mock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mock-token' },
    body: JSON.stringify(body),
  }));
}

(async () => {
  const named = 'QA TEST 20-minute walk';
  let result = await request({
    mode: 'quick-move',
    goalTitle: 'Stay active',
    userMessage: named,
    activityMinutes: 20,
    kneeReadiness: 'unsure',
  });
  assert.equal(result.status, 200, await result.clone().text());
  const proposal = (await result.json()).proposal;
  const sent = calls.filter((call) => call.body && call.body.userMessage === named).at(-1);
  assert.ok(sent, 'quick-move should send the person\'s message to the model');
  assert.equal(Object.prototype.hasOwnProperty.call(sent.body, 'kneeReadiness'), false);
  assert.equal(sent.system.includes('old knee blocker'), false);
  assert.equal(proposal.move.title, named);
  assert.equal(JSON.stringify(proposal).includes('knee'), false);
  assert.match(proposal.move.steps.join(' '), /20 minutes/);

  calls.length = 0;
  result = await request({
    mode: 'quick-move',
    goalTitle: 'Stay active',
    userMessage: named,
    activityMinutes: 20,
    kneeReadiness: 'still',
    progressEntries: [{ entry_type: 'blocker', content: 'My knee still hurts on hills' }],
  });
  assert.equal(result.status, 200, await result.clone().text());
  const kept = (await result.json()).proposal;
  const stated = calls.filter((call) => call.body && call.body.userMessage === named).at(-1);
  assert.equal(stated.body.kneeReadiness, 'still');
  assert.match(JSON.stringify(kept), /knee/i);

  console.log('PASS: Coach uses only context that exists and does not invent a knee');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
