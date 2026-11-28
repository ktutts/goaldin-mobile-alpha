// GOAL'D IN V31 - people-first network, existing mutual acceptance preserved.
// Fail closed on unexpected source; do not overwrite the active Circle with old code.
const fs = require('node:fs');
const path = require('node:path');
const file = path.join(process.cwd(), 'app', 'circle.tsx');
const component = path.join(process.cwd(), 'components', 'CircleNetworkHub.tsx');
const backup = `${file}.before-v31-network.bak`;

function stop(msg) { console.error('STOP:', msg, 'No existing Circle source was changed.'); process.exit(1); }
if (!fs.existsSync(file) || !fs.existsSync(component)) stop('Run this from the project root after extracting the V31 ZIP.');
const src = fs.readFileSync(file, 'utf8');
const windows = src.includes('\r\n');
let code = src.replace(/\r\n/g, '\n');
const mark = 'GOALDIN V31 NETWORK HUB';
if (code.includes(mark)) { console.log('V31 Network Hub already installed. No changes.'); process.exit(0); }
const beforeImport = "import CirclePeopleFeed from '@/components/CirclePeopleFeed';";
const beforeFeed = '        <CirclePeopleFeed\n';
if (code.split(beforeImport).length !== 2 || code.split(beforeFeed).length !== 2) {
  stop('Expected V28/V29/V30 Circle import or feed anchor not found exactly once.');
}
if (!code.includes("supabase.rpc('request_network_connection'") ||
    !code.includes("supabase.rpc('respond_network_connection'") ||
    !code.includes("supabase.rpc('respond_connection'")) {
  stop('The existing mutual-acceptance Supabase flows were not found.');
}
if (!code.includes('const acceptedNetwork = network.filter(') || !code.includes('const acceptedInner = inner.filter(')) {
  stop('Existing Network or Inner 5 state was not found.');
}
if (fs.existsSync(backup)) stop('A V31 backup already exists. Review the existing patch before retrying.');
code = code.replace(beforeImport, beforeImport + "\nimport CircleNetworkHub from '@/components/CircleNetworkHub';");

const hub = `        {/* GOALDIN V31 NETWORK HUB: accessible alongside, not replacing, the Inner 5. */}
        <CircleNetworkHub
          people={acceptedNetwork.filter(p => !inner.some(i => i.member_id === p.member_id))
            .map(p => ({ id: p.member_id, name: p.display_name || 'Connection' }))}
          innerCount={acceptedInner.length}
          incomingInner={inner.filter(p => p.status === 'pending' && p.incoming)
            .map(p => ({ conn_id: p.conn_id, member_id: p.member_id, name: p.display_name || 'Member' }))}
          outgoingInner={inner.filter(p => p.status === 'pending' && !p.incoming)
            .map(p => ({ conn_id: p.conn_id, member_id: p.member_id, name: p.display_name || 'Member' }))}
          incomingNetwork={network.filter(p => p.status === 'pending' && p.incoming)
            .map(p => ({ conn_id: p.conn_id, member_id: p.member_id, name: p.display_name || 'Member' }))}
          outgoingNetwork={network.filter(p => p.status === 'pending' && !p.incoming)
            .map(p => ({ conn_id: p.conn_id, member_id: p.member_id, name: p.display_name || 'Member' }))}
          networkReady={networkReady}
          busy={busy}
          myCode={myCode}
          onSelectPerson={setQuickPersonId}
          onOpenInner={() => { setInnerCode(''); setAddInnerOpen(true); }}
          onInviteToInner={requestNetworkPersonForInner}
          onAcceptInner={respondToInnerRequest}
          onRespondNetwork={(id, accept) => run(() => supabase.rpc('respond_network_connection', {
            p_conn: id, p_accept: accept,
          }))}
          onCancelNetwork={(id) => run(() => supabase.rpc('remove_network_connection', { p_conn: id }))}
          onRequestNetwork={(personCode) => run(() => supabase.rpc('request_network_connection', {
            p_code: personCode,
          }), 'Connection requested. They can accept it directly from their Circle.')}
          onShareInvite={() => void shareNewPersonCode()}
        />
`;
code = code.replace(beforeFeed, hub + beforeFeed);

const oldCopy = `message: \`I'd like to connect with you on GOAL'D IN so we can help each other make progress.\\n\\nWhen you're using the current GOAL'D IN app, open YOU → Your Circle → Network, enter my code \${myCode}, and request a connection.\\n\\nOnce I accept, I can send a separate invitation for the goal I'd like help with. You'll decide whether to join and what to see. Nothing is shared automatically.\`,`;
const newCopy = `message: \`Let's connect on GOAL'D IN! Open Circle of Strength → MY NETWORK → INVITE PEOPLE, and enter my code: \${myCode}. Tap CONNECT, and I'll approve your request. A Network connection doesn't share private goals or add anyone to the Inner 5.\`,`;
if (code.includes(oldCopy)) code = code.replace(oldCopy, newCopy);
else console.log('V31: Share wording varies in this source; original privacy-safe copy retained.');

fs.copyFileSync(file, backup, fs.constants.COPYFILE_EXCL);
fs.writeFileSync(file, windows ? code.replace(/\n/g, '\r\n') : code, 'utf8');
console.log('V31 PASS: Network hub added above the feed. Existing Inner 5 and sharing permissions preserved.');
console.log('Backup:', path.relative(process.cwd(), backup));
console.log('Run: node tests\\test-v31-circle-network.cjs');
console.log('Then: npx.cmd tsc --noEmit');
