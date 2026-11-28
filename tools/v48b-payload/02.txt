// GOAL'D IN — Circle Network Hub (V31 field-test candidate).
// A people-first view; private goals and membership data are never loaded here.
// All connection writes remain explicit and are performed by the existing
// Supabase RPC callbacks supplied from app/circle.tsx.
import { useEffect, useState } from 'react'; // GOALDIN V37 CIRCLE PLUS
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import CircleAvatar from '@/components/CircleAvatar';

const GOLD = '#FFE08A';
const TEXT = '#F8F2E5';
const DIM = '#B9AD96';

type Person = { id: string; name: string };
type Invitation = { conn_id: string; member_id: string; name: string };

type Props = {
  people: Person[];
  initialInviteCode?: string;
  innerCount: number;
  incomingInner: Invitation[];
  outgoingInner: Invitation[];
  incomingNetwork: Invitation[];
  outgoingNetwork: Invitation[];
  networkReady: boolean;
  busy: boolean;
  myCode: string;
  onSelectPerson: (memberId: string) => void;
  onOpenInner: () => void;
  onInviteToInner: (memberId: string, name: string) => void | Promise<void>;
  onAcceptInner: (connectionId: string, accept: boolean) => void | Promise<void>;
  onRespondNetwork: (connectionId: string, accept: boolean) => void | Promise<boolean>;
  onCancelNetwork: (connectionId: string) => void | Promise<boolean>;
  onRequestNetwork: (code: string) => Promise<boolean>;
  onShareInvite: () => void | Promise<void>;
};

function Action({ text, onPress, muted = false, disabled = false }: {
  text: string; onPress: () => void; muted?: boolean; disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={[s.action, muted && s.actionMuted, disabled && s.disabled]}>
      <Text style={[s.actionText, muted && s.actionTextMuted]}>{text}</Text>
    </Pressable>
  );
}

export default function CircleNetworkHub({
  people, initialInviteCode = '', innerCount, incomingInner, outgoingInner, incomingNetwork,
  outgoingNetwork, networkReady, busy, myCode, onSelectPerson,
  onOpenInner, onInviteToInner, onAcceptInner, onRespondNetwork,
  onCancelNetwork, onRequestNetwork, onShareInvite,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  useEffect(() => {
    if (!/^[A-Z0-9]{12}$/.test(initialInviteCode)) return;
    setInviteCode(initialInviteCode);
    setInviteOpen(true);
  }, [initialInviteCode]);
  const [sending, setSending] = useState(false);
  const incomingCount = incomingInner.length + incomingNetwork.length;
  const outgoingCount = outgoingInner.length + outgoingNetwork.length;
  const sendRequest = async () => {
    if (sending || busy || !networkReady || inviteCode.length !== 12) return;
    setSending(true);
    try {
      const accepted = await onRequestNetwork(inviteCode);
      if (accepted) { setInviteCode(''); setInviteOpen(false); }
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={s.panel}>
      <View style={s.titleRow}>
        <View style={s.titleLeft}>
          <Ionicons name="people-outline" color={GOLD} size={23}/>
          <View style={{ flex: 1 }}>
            <Text style={s.eyebrow}>YOUR PEOPLE · BEYOND THE INNER 5</Text>
            <Text style={s.title}>MY NETWORK</Text>
          </View>
        </View>
        <View style={s.countPill}><Text style={s.countText}>{people.length}</Text></View>
      </View>
      <Text style={s.subtitle}>Friends, teammates, mentors and helping hands.</Text>

      {incomingCount > 0 && <View style={s.requests}>
        <View style={s.requestHead}>
          <Ionicons name="mail-unread-outline" color={GOLD} size={20}/>
          <Text style={s.requestTitle}>{incomingCount} {incomingCount === 1 ? 'PERSON' : 'PEOPLE'} WAITING FOR YOU</Text>
        </View>
        {incomingInner.map(person => (
          <View key={`inner-${person.conn_id}`} style={s.requestRow}>
            <CircleAvatar memberId={person.member_id} name={person.name} size={51}/>
            <View style={s.requestIdentity}>
              <Text style={s.personName} numberOfLines={1}>{person.name}</Text>
              <Text style={s.personContext}>Wants to join your Inner 5</Text>
            </View>
            <View style={s.requestButtons}>
              <Action text="ACCEPT" disabled={busy} onPress={() => void onAcceptInner(person.conn_id, true)}/>
              <Action text="NOT NOW" muted disabled={busy} onPress={() => void onAcceptInner(person.conn_id, false)}/>
            </View>
          </View>
        ))}
        {incomingNetwork.map(person => (
          <View key={`network-${person.conn_id}`} style={s.requestRow}>
            <CircleAvatar memberId={person.member_id} name={person.name} size={51}/>
            <View style={s.requestIdentity}>
              <Text style={s.personName} numberOfLines={1}>{person.name}</Text>
              <Text style={s.personContext}>Wants to connect in your Network</Text>
            </View>
            <View style={s.requestButtons}>
              <Action text="ACCEPT" disabled={busy} onPress={() => void onRespondNetwork(person.conn_id, true)}/>
              <Action text="NOT NOW" muted disabled={busy} onPress={() => void onRespondNetwork(person.conn_id, false)}/>
            </View>
          </View>
        ))}
        <Text style={s.privacy}>Accepting a person never shares a private goal or Path automatically.</Text>
      </View>}

      <View style={s.primaryActions}>
        <Action text={inviteOpen ? 'CLOSE INVITE' : '+ INVITE PEOPLE'} disabled={!networkReady} onPress={() => setInviteOpen(v => !v)}/>
        <Action text={`INNER 5  ${innerCount}/5`} muted onPress={onOpenInner}/>
      </View>

      {inviteOpen && <View style={s.invitePanel}>
        <Text style={s.inviteTitle}>{initialInviteCode ? 'Finish your invitation' : 'Invite someone you know.'}</Text>
        <Text style={s.help}>Send your invite link, or paste their code below. Connections require acceptance.</Text>
        <Action text="SEND INVITE LINK" onPress={onShareInvite} disabled={!myCode || !networkReady}/>
        <Text style={s.code} selectable>{(myCode.match(/.{1,4}/g) || []).join(' ') || '—'}</Text>
        <Text style={s.inputLabel}>THEIR 12-CHARACTER INVITE CODE</Text>
        <View style={s.inputRow}>
          <TextInput style={s.codeInput} accessibilityLabel="Their 12-character invitation code"
            value={inviteCode} maxLength={40} autoCapitalize="characters" autoCorrect={false}
            onChangeText={v => setInviteCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}
            placeholder="ENTER CODE" placeholderTextColor="#94846A" />
          <Action text={sending ? 'SENDING…' : 'CONNECT'} disabled={sending || busy || inviteCode.length !== 12}
            onPress={() => { void sendRequest(); }}/>
        </View>
        <Text style={s.privacy}>A Network connection is separate from becoming part of someone's Inner 5. Both require acceptance.</Text>
      </View>}

      {!networkReady && <Text style={s.help}>Network invitations are unavailable right now. Your Inner 5 remains available.</Text>}

      {outgoingCount > 0 && <View style={s.sentPanel}>
        <Text style={s.sentTitle}>SENT · AWAITING A REPLY ({outgoingCount})</Text>
        {outgoingInner.map(person => (
          <View key={`out-inner-${person.conn_id}`} style={s.sentLine}>
            <Ionicons name="time-outline" color={GOLD} size={17}/>
            <Text style={s.sentText}>{person.name} · Inner 5 request pending</Text>
          </View>
        ))}
        {outgoingNetwork.map(person => (
          <View key={`out-net-${person.conn_id}`} style={s.sentLine}>
            <Ionicons name="time-outline" color={GOLD} size={17}/>
            <Text style={s.sentText}>{person.name} · Network request pending</Text>
            <Pressable accessibilityRole="button" disabled={busy}
              accessibilityLabel={`Cancel Network request for ${person.name}`}
              onPress={() => void onCancelNetwork(person.conn_id)}>
              <Text style={s.cancel}>CANCEL</Text>
            </Pressable>
          </View>
        ))}
      </View>}

      {people.length ? <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.faceStrip}
          accessibilityLabel="Your Network connections">
          {people.map(person => <Pressable key={person.id} accessibilityRole="button"
            accessibilityLabel={`Open ${person.name} in your Network`}
            style={s.face} onPress={() => onSelectPerson(person.id)}>
            <View style={s.faceRing}><CircleAvatar memberId={person.id} name={person.name} size={67}/></View>
            <Text style={s.faceName} numberOfLines={2}>{person.name}</Text>
          </Pressable>)}
        </ScrollView>
        <Pressable accessibilityRole="button" onPress={() => setExpanded(v => !v)}
          accessibilityState={{ expanded }} style={s.expandButton}>
          <Text style={s.expandText}>{expanded ? 'SHOW LESS' : `SEE ALL ${people.length} CONNECTION${people.length === 1 ? '' : 'S'}`}</Text>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} color={GOLD} size={18}/>
        </Pressable>
        {expanded && <View style={s.fullList}>
          {people.map(person => <View key={`all-${person.id}`} style={s.fullPerson}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Open ${person.name}`}
              style={s.fullPersonMain} onPress={() => onSelectPerson(person.id)}>
              <CircleAvatar memberId={person.id} name={person.name} size={57}/>
              <Text style={[s.personName, { flex: 1 }]} numberOfLines={2}>{person.name}</Text>
              <Ionicons name="chevron-forward" color={GOLD} size={20}/>
            </Pressable>
            {innerCount < 5 && <Action text="INVITE TO INNER 5" muted disabled={busy}
              onPress={() => void onInviteToInner(person.id, person.name)}/>}
          </View>)}
        </View>}
      </> : <View style={s.empty}>
        <Ionicons name="people-circle-outline" color="#A7864A" size={32}/>
        <Text style={s.emptyTitle}>Good things start with people.</Text>
        <Text style={s.help}>Invite one person you trust. Your Network can grow naturally as you work toward real goals.</Text>
      </View>}
    </View>
  );
}

const s = StyleSheet.create({
  panel: { marginTop: 16, marginBottom: 12, borderWidth: 1.25, borderColor: '#A98543', borderRadius: 23,
    backgroundColor: '#18140F', padding: 17, overflow: 'hidden' },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 9 },
  titleLeft: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10 },
  eyebrow: { color: '#BFA66A', fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  title: { color: TEXT, fontSize: 25, fontWeight: '900', letterSpacing: 0.3, marginTop: 2 },
  countPill: { minWidth: 50, borderWidth: 1, borderColor: '#806538', borderRadius: 18, padding: 8, alignItems: 'center' },
  countText: { color: GOLD, fontSize: 20, fontWeight: '900' },
  subtitle: { color: DIM, fontSize: 13, lineHeight: 19, marginTop: 9, marginBottom: 13 },
  primaryActions: { flexDirection: 'row', gap: 10, marginTop: 5 },
  action: { minHeight: 44, flex: 1, backgroundColor: GOLD, borderRadius: 13,
    paddingHorizontal: 10, paddingVertical: 10, justifyContent: 'center', alignItems: 'center' },
  actionMuted: { backgroundColor: '#2A241A', borderWidth: 1, borderColor: '#8D7042' },
  actionText: { color: '#16110A', fontWeight: '900', fontSize: 11, textAlign: 'center', letterSpacing: 0.15 },
  actionTextMuted: { color: GOLD },
  disabled: { opacity: 0.45 },
  faceStrip: { gap: 13, paddingVertical: 16, paddingRight: 9 },
  face: { width: 94, alignItems: 'center', gap: 8 },
  faceRing: { borderRadius: 100, padding: 3, borderColor: '#D5AF65', borderWidth: 1.5 },
  faceName: { color: TEXT, fontSize: 12, fontWeight: '700', textAlign: 'center', lineHeight: 16 },
  expandButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    borderTopWidth: 1, borderTopColor: '#56452C' },
  expandText: { color: GOLD, fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  fullList: { gap: 9, marginTop: 8 },
  fullPerson: { backgroundColor: '#252018', borderWidth: 1, borderColor: '#5D4A2E', borderRadius: 16, padding: 11, gap: 8 },
  fullPersonMain: { flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 58 },
  personName: { color: TEXT, fontSize: 17, fontWeight: '800' },
  personContext: { color: DIM, fontSize: 12, lineHeight: 16 },
  requests: { backgroundColor: '#2D2415', borderWidth: 1, borderColor: '#C9A255', borderRadius: 17,
    padding: 12, gap: 9, marginBottom: 10 },
  requestHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 5 },
  requestTitle: { color: GOLD, fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  requestRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 9, paddingVertical: 8,
    borderTopColor: '#695435', borderTopWidth: 1 },
  requestIdentity: { flex: 1, minWidth: 95 },
  requestButtons: { width: '100%', flexDirection: 'row', gap: 8 },
  privacy: { color: '#CABD9D', fontSize: 11, lineHeight: 17, marginTop: 6 },
  invitePanel: { marginTop: 13, backgroundColor: '#231D14', borderRadius: 17, padding: 14, gap: 9,
    borderColor: '#615033', borderWidth: 1 },
  inviteTitle: { color: TEXT, fontSize: 17, fontWeight: '900' },
  help: { color: DIM, fontSize: 12, lineHeight: 19 },
  code: { color: GOLD, fontSize: 23, fontWeight: '900', letterSpacing: 1.5, textAlign: 'center' },
  inputLabel: { color: GOLD, fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  codeInput: { color: TEXT, borderColor: '#947A4D', borderWidth: 1, borderRadius: 11,
    flex: 1, minWidth: 0, paddingHorizontal: 11, minHeight: 48, fontSize: 13 },
  sentPanel: { marginTop: 14, backgroundColor: '#221B14', borderRadius: 13, padding: 11, gap: 8 },
  sentTitle: { color: GOLD, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  sentLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sentText: { flex: 1, color: DIM, fontSize: 12 },
  cancel: { color: '#E8BE82', paddingVertical: 9, fontSize: 11, fontWeight: '800' },
  empty: { backgroundColor: '#221D16', alignItems: 'center', gap: 8, padding: 20, borderRadius: 15, marginTop: 15 },
  emptyTitle: { color: TEXT, fontSize: 17, fontWeight: '900' },
});
