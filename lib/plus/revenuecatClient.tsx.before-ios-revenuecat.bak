import { useEffect } from 'react';
import { Platform } from 'react-native';
import Purchases from 'react-native-purchases';
import { supabase } from '@/lib/supabase';

// Only RevenueCat PUBLIC platform SDK keys belong in EXPO_PUBLIC_*.
// Never put a RevenueCat secret/server API key or Apple's .p8 key in Expo config.
const iosKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY || '';
const androidKey = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY
  || process.env.EXPO_PUBLIC_REVENUECAT_GOOGLE_API_KEY
  || '';
const platformKey = Platform.OS === 'ios' ? iosKey : Platform.OS === 'android' ? androidKey : '';
let configured = false;
let currentUserId: string | null = null;
let task: Promise<void> = Promise.resolve();

async function switchIdentity(nextId: string | null): Promise<void> {
  // Each platform has a distinct public SDK key, but the identified account ID is the same.
  if (!platformKey) return; // also prevents native purchase SDK calls on web
  if (!configured) {
    if (!nextId) return; // avoid an anonymous RevenueCat identity before app login
    if (Platform.OS === 'ios') {
      Purchases.configure({ apiKey: iosKey, appUserID: nextId });
    } else {
      // Keep the existing Android configuration exactly as it was.
      Purchases.configure({ apiKey: androidKey, appUserID: nextId });
    }
    configured = true;
    currentUserId = nextId;
    await Purchases.getCustomerInfo(); // make the signed-in customer visible in the RevenueCat dashboard
    return;
  }
  if (currentUserId === nextId) return;
  if (nextId) {
    await Purchases.logIn(nextId);
    currentUserId = nextId;
    await Purchases.getCustomerInfo();
  } else {
    // Erase the locally identified customer's cached RevenueCat session.
    await Purchases.logOut();
    currentUserId = null;
  }
}
function enqueueIdentity(id: string | null) {
  task = task.then(() => switchIdentity(id)).catch((error) => {
    console.warn('RevenueCat identity sync failed; PLUS will require a verified refresh.', error);
  });
}

/** Mount once at app root after V27's legal gate; never activates purchases. */
export function RevenueCatIdentityBridge() {
  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data, error }) => {
      if (!error && active) enqueueIdentity(data.user?.id ?? null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      // Supabase recommends deferring async work until after the auth callback.
      setTimeout(() => { if (active) enqueueIdentity(session?.user?.id ?? null); }, 0);
    });
    return () => { active = false; subscription.unsubscribe(); enqueueIdentity(null); };
  }, []);
  return null;
}
