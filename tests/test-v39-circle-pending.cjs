'use strict';
const fs = require('fs');
const assert = require('assert');
const child = require('child_process');
const path = require('path');
const source = fs.readFileSync(path.join(process.cwd(), 'app/circle.tsx'), 'utf8');
assert(source.includes('GOALDIN_V39_PENDING_PATH_MODAL'), 'V39 pending Path modal not found');
assert(source.includes('onPress={() => setPendingPathOpen(true)}'), 'Pending row not wired to modal');
assert(source.includes('visible={pendingPathOpen}'), 'Modal not controlled');
assert(source.includes('outgoingInvites.map(item =>'), 'Pending list not personalized');
assert(source.includes("p_invite: item.invite_id"), 'Cancel must target specific invitation');
assert(source.includes("'CANCEL INVITATION'"), 'Cancellation confirmation missing');
assert(source.includes('Math.max(iosSafeInsets.top + 12, 56)'), 'Safe-area top padding missing');
assert(!source.includes('setManageOpen(true); setPanel(\'teams\'); }} accessibilityRole="button"\n              accessibilityLabel={`View ${outgoingInvites.length}'), 'Old silent pending handler remains');
// The user can grant/revoke goal access per invite; this patch must not alter core data flow.
for (const required of ['invite_goal_teammate', 'respond_goal_teammate', 'CircleNetworkHub', 'pathInvitesOpen'])
  assert(source.includes(required), `Existing Circle feature missing: ${required}`);
const tsc = child.spawnSync('tsc', ['--noEmit','--noResolve','--jsx','react-jsx','--target','ES2020', '--lib','es2020,dom', 'app/circle.tsx'], { cwd:process.cwd(), encoding:'utf8' });
const diagnostics=(tsc.stdout+'\n'+tsc.stderr).split('\n').filter(x => x && !/TS2307|TS2503|TS2580|TS2688/.test(x));
// Because this stand-alone check doesn't contain project deps, only use parse/syntax codes.
const syntaxErrors=diagnostics.filter(x=>/error TS1\d{3}:|error TS170\d:|error TS138\d:/.test(x));
assert.strictEqual(syntaxErrors.length, 0, syntaxErrors.join('\n'));
console.log('V39 PASS: responsive pending invitation dialog, names/goals, cancellation confirmation, safe area, existing Circle flows preserved, TSX syntax.');
