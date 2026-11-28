import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { getVerifiedPlusStatus, PLUS_NOT_READY, type PlusStatus } from '@/lib/plus/access';

// V38: the server determines entitlement. This is a status display only.
const G = '#E8BA58';
const C = '#F1E2C9';
const M = '#B8A98E';
const EDGE = '#5E4B2E';

export function PlusMembershipStatus() {
  const [status, setStatus] = useState<PlusStatus>(PLUS_NOT_READY);
  const [loading, setLoading] = useState(true);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setStatus(PLUS_NOT_READY);
    setAccountId(null);
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!live) return;
      setAccountId(user?.id ?? null);
      const verified = await getVerifiedPlusStatus();
      if (live) setStatus(verified);
    })().catch(() => {
      if (live) setStatus({ ...PLUS_NOT_READY, error: 'Could not check access.' });
    }).finally(() => {
      if (live) setLoading(false);
    });
    return () => { live = false; };
  }, [refreshKey]);
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => setRefreshKey(v => v + 1));
    return () => subscription.unsubscribe();
  }, []);
  const label = loading ? 'CHECKING MEMBERSHIP' : status.active
    ? (status.source === 'complimentary' ? 'COMPLIMENTARY PLUS · VERIFIED' : 'PLUS · VERIFIED')
    : status.error ? 'MEMBERSHIP CHECK UNAVAILABLE' : 'GOAL’D IN FREE';
  const summary = loading ? 'Checking your account securely…' : status.active
    ? 'Your PLUS access is verified. Use advanced tools with this account.'
    : status.error ? 'FREE still works. Refresh to verify PLUS.' : 'Your goals, quick activities and Circle are ready. No payment required.';
  return <View style={{ borderWidth: 1, borderColor: status.active ? G : EDGE, borderRadius: 13, padding: 12, gap: 7, backgroundColor: '#18140E' }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text style={{ color: G, fontWeight: '900', fontSize: 12.5 }}>{label}</Text>
        <Text style={{ color: C, fontSize: 11.5, lineHeight: 17 }}>{summary}</Text>
      </View>
      {loading ? <ActivityIndicator color={G}/> : <Pressable
        accessibilityRole="button" accessibilityLabel="Refresh membership verification"
        hitSlop={8} onPress={() => setRefreshKey(v => v + 1)}
        style={{ minWidth: 62, minHeight: 44, borderWidth: 1, borderColor: G, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7 }}>
        <Text style={{ color: G, fontWeight: '900', fontSize: 11 }}>REFRESH</Text>
      </Pressable>}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={showDetails ? 'Hide account and membership details' : 'Show account and membership details'}
      onPress={() => setShowDetails(value => !value)} hitSlop={8}
      style={{ minHeight: 40, paddingTop: 4, justifyContent: 'center', alignSelf: 'flex-start' }}>
      <Text style={{ color: M, fontSize: 11.5, fontWeight: '800' }}>{showDetails ? 'HIDE ACCOUNT DETAILS  ▲' : 'ACCOUNT DETAILS  ▼'}</Text>
    </Pressable>
    {showDetails && <View style={{ borderTopWidth: 1, borderTopColor: EDGE, paddingTop: 10, gap: 6 }}>
      <Text style={{ color: C, fontSize: 11.5, lineHeight: 17 }}>
        {status.active
          ? (status.expiresAt ? `Verified access until ${new Date(status.expiresAt).toLocaleDateString()}.` : 'Your PLUS access is verified.')
          : (status.error || 'No active PLUS entitlement on this account yet. FREE is always available.')}
      </Text>
      {accountId && <>
        <Text style={{ color: M, fontSize: 11, lineHeight: 16 }}>Account ID for a private complimentary grant (long-press to copy):</Text>
        <Text selectable style={{ color: C, fontSize: 11 }}>{accountId}</Text>
      </>}
      <Text style={{ color: M, fontSize: 10.5, lineHeight: 15 }}>
        Membership is verified by the server using your signed-in account. TestFlight and Google Play testing do not grant PLUS automatically. Complimentary grants do not start subscriptions.
      </Text>
    </View>}
  </View>;
}
