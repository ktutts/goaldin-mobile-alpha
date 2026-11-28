// V37 static contract & TSX syntax tests; device and remote integration still required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = process.cwd();
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const circle = read('app/circle.tsx');
const hub = read('components/CircleNetworkHub.tsx');
const hr = read('app/heart-rate-zones.tsx');
const session = read('components/plus/PlusLiveZoneSession.tsx');
const matrix = read('components/plus/FreePlusComparison.tsx');
function has(source, fragment, context) { assert(source.includes(fragment),`Missing ${context}: ${fragment}`); }
// Invitation link: code validated, no auto-connection, incoming invitations require approval.
has(circle,'ExpoLinking.createURL(\'circle\'', 'deep-link invite creation');
has(circle,"/^[A-Za-z0-9]{12}$/.test(inviteFromLink)", 'strict invite param validation');
has(circle,'initialInviteCode={safeInviteCode}', 'pass code to Hub');
has(hub,'setInviteOpen(true)', 'open invite panel from deep link');
has(hub,'onPress={() => { void sendRequest(); }}', 'recipient must press CONNECT');
has(hub,'onRespondNetwork(person.conn_id, true)', 'sender must accept');
has(hub,'onAcceptInner(person.conn_id, true)', 'Inner 5 is separately accepted');
has(hub,'never shares a private goal', 'privacy is explained');
assert(!circle.includes('autoAcceptConnection'), 'No automatic acceptance allowed.');
// Premium is checked against an authenticated server result, not local UI flag.
has(session,"import { getVerifiedPlusStatus }",'server-verified PLUS');
has(session,'result?.active === true && result.configured === true','fail-closed entitlement');
has(session,"AppState.currentState !== 'active'",'no background time counting');
has(session,'Date.now() - sampleAt > 3000','no stale BPM time counting');
has(session,"if (!current.live || !current.target || current.bpm == null",'requires live monitor and target');
has(session,'!running || !entitled','no session when not PLUS');
has(hr,"live={status === 'connected'}",'no simulated data for PLUS session');
has(matrix,"{ name: 'Live HR zone session summary', free: false, plus: true",'honest matrix');
has(matrix,"'Background workout voice cues & deeper insights'",'future feature remains planned');
has(circle,"supabase.rpc('request_network_connection'",'existing network RPC preserved');
has(circle,"supabase.rpc('respond_connection'",'existing Inner 5 RPC preserved');
const TSX = ['app/circle.tsx','components/CircleNetworkHub.tsx','app/heart-rate-zones.tsx','components/plus/PlusLiveZoneSession.tsx','components/plus/FreePlusComparison.tsx'];
let ts;
try { ts = require('typescript'); } catch { /* optional - full check is npx.cmd tsc --noEmit */ }
if (ts) for (const file of TSX) {
  const syntax = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.equal(syntax.parseDiagnostics.length,0,`${file} invalid TSX`);
}
console.log('V37 PASS (static): explicit Circle link request/accept, separate Inner 5, private data isolation, verified PLUS foreground HR summary, truthful matrix'+(ts?', and TSX syntax.':'. Run TypeScript separately.'));
console.log('Still requires REAL iOS/Android devices, BLE hardware, and TestFlight crash-log QA.');
