import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { assertQaSupabaseTarget } from '@/lib/qaSupabaseGuard';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

assertQaSupabaseTarget(url, process.env.APP_VARIANT);

if (!url && !key) {
  throw new Error('Missing Supabase environment variables: EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
}

if (!url) {
  throw new Error('Missing Supabase environment variable: EXPO_PUBLIC_SUPABASE_URL');
}

if (!key) {
  throw new Error('Missing Supabase environment variable: EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
}

export const supabase = createClient(url, key, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
