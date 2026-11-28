'use strict';
/** GOAL'D IN V39: Replace misleading silent pending Path navigation with a focused read-only status panel and explicit cancellation. */
const fs = require('fs');
const path = require('path');
const file = path.join(process.cwd(), 'app', 'circle.tsx');
const marker = 'GOALDIN_V39_PENDING_PATH_MODAL';
if (!fs.existsSync(file)) { console.error('V39 STOP: app/circle.tsx not found. Run from the live project root.'); process.exit(1); }
let code = fs.readFileSync(file, 'utf8');
if (code.includes(marker)) { console.log('V39 ALREADY INSTALLED: Nothing changed.'); process.exit(0); }
function expectOnce(source, needle, label) {
  const matches = source.split(needle).length - 1;
  if (matches !== 1) throw new Error(`V39 STOP: ${label} expected once, found ${matches}. No existing code changed.`);
}
const stateOld = '  const [pathInvitesOpen, setPathInvitesOpen] = useState(false);';
const rowOld = `          {outgoingInvites.length > 0 && (
            <Pressable onPress={() => { setManageOpen(true); setPanel('teams'); }} accessibilityRole="button"
              accessibilityLabel={\`View \${outgoingInvites.length} sent Path invitations awaiting replies\`} style={styles.circleCompactAlert}>
              <Ionicons name="time-outline" color={GOLD} size={18}/>
              <Text style={styles.circleCompactAlertText}>{outgoingInvites.length} awaiting a reply</Text>
              <Ionicons name="chevron-forward" color={GOLD} size={17}/>
            </Pressable>
          )}`;
const modalAnchor = '      {/* Quick accepted/declined Path invitations: no need to find a management tab. */}';
const structural = [
  [stateOld,'pending Path modal state'],
  [rowOld,'outgoing invitations button'],
  [modalAnchor,'Path invitation modal insertion point'],
  ['  const outgoingInvites = team.filter(t => t.status === \'pending\' && !t.incoming);','outgoing invite data'],
  ["supabase.rpc('remove_goal_teammate'",'existing invitation cancellation RPC'],
];
try { structural.forEach(([needle, label]) => { if(label==='existing invitation cancellation RPC') {if(!code.includes(needle)) throw Error('V39 STOP: Existing removal API missing. No existing code changed.');} else expectOnce(code, needle, label);}); }
catch(err) {console.error(err.message);process.exit(1);}
code = code.replace(stateOld, stateOld+'\n  const [pendingPathOpen, setPendingPathOpen] = useState(false);');
code = code.replace(rowOld, `          {outgoingInvites.length > 0 && (
            <Pressable onPress={() => setPendingPathOpen(true)} accessibilityRole="button"
              accessibilityLabel={\`View \${outgoingInvites.length} pending goal invitations\`} style={styles.circleCompactAlert}>
              <Ionicons name="time-outline" color={GOLD} size={18}/>
              <Text style={styles.circleCompactAlertText}>{outgoingInvites.length} sent Path invite{outgoingInvites.length === 1 ? '' : 's'} · VIEW</Text>
              <Ionicons name="chevron-forward" color={GOLD} size={17}/>
            </Pressable>
          )}`);
const modal = `      {/* ${marker}: short, immediately visible status for pending goal-specific invitations. */}
      <Modal visible={pendingPathOpen} transparent animationType="fade" onRequestClose={() => setPendingPathOpen(false)}>
        <View style={[styles.modalShade, { paddingTop: Math.max(iosSafeInsets.top + 12, 56), paddingBottom: Math.max(iosSafeInsets.bottom + 12, 24) }]}>
          <View style={styles.modalPanel}>
            <View style={styles.modalTop}>
              <Ionicons name="time-outline" color={GOLD} size={23}/>
              <Text style={styles.modalKicker}>SENT PATH INVITATIONS</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close pending invitations" hitSlop={10}
                onPress={() => setPendingPathOpen(false)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="close" size={24} color={GOLD}/>
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 12 }}>
              <Text style={styles.modalTitle}>Waiting for their decision</Text>
              <Text style={styles.muted}>These are invitations to help with a particular Path—not friend requests or messages. The other person can accept or decline in their Circle.</Text>
              {outgoingInvites.length === 0 && <Text style={styles.muted}>No Path invitations are waiting for a response.</Text>}
              {outgoingInvites.map(item => (
                <View key={item.invite_id} style={styles.card}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <CircleAvatar memberId={item.person_id} name={item.person_name || 'Connection'} size={46}/>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{item.person_name || 'Connection'}</Text>
                      <Text style={styles.muted}>{item.goal_title}</Text>
                    </View>
                    <Ionicons name="time-outline" color={GOLD} size={19}/>
                  </View>
                  <Text style={[styles.muted, { marginTop: 9 }]}>
                    {item.role === 'advisor' ? 'Asked for advice' : item.role === 'teammate' ? 'Invited to work together' : 'Asked for encouragement'}.
                    {' '}If accepted, they can see {item.access_scope === 'title_only' ? 'the goal title' : 'the goal title and Current Move'}.
                  </Text>
                  {!!item.invitation_note && <Text style={[styles.muted, { marginTop: 8 }]}>“{item.invitation_note}”</Text>}
                  <GoldButton title="CANCEL THIS INVITATION" muted disabled={busy} onPress={() => Alert.alert(
                    'Cancel this Path invitation?',
                    \`This cancels \${item.person_name || 'this person'}'s invitation to \${item.goal_title}. It does not remove them from your Circle.\`,
                    [{ text: 'KEEP INVITATION', style: 'cancel' },
                     { text: 'CANCEL INVITATION', style: 'destructive', onPress: () => { void run(() => supabase.rpc('remove_goal_teammate', { p_invite: item.invite_id })); } }],
                  )}/>
                </View>
              ))}
              <GoldButton title="DONE" muted onPress={() => setPendingPathOpen(false)}/>
            </ScrollView>
          </View>
        </View>
      </Modal>
`;
code = code.replace(modalAnchor, modal+modalAnchor);
if (!code.includes(marker)) throw new Error('V39 STOP: Marker not installed.');
fs.copyFileSync(file, `${file}.before-v39-pending.bak`);
fs.writeFileSync(file, code);
console.log('V39 UPDATED app/circle.tsx: pending Path invitations now open a focused, actionable dialog.');
console.log('Backup: app/circle.tsx.before-v39-pending.bak');
console.log('No SQL, subscriptions, profile sharing, or native dependencies were changed.');
