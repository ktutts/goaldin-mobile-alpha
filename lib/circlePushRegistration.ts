import { useEffect } from 'react';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';

/** Device registration only. A missing native push module must never block app startup. */
export function useCirclePushRegistration() {
  useEffect(() => {
    let mounted = true;

    async function register() {
      try {
        // Load native dependencies only inside the guarded registration attempt.
        // Some development builds lack ExpoDevice or ExpoNotifications.
        const Device: typeof import('expo-device') = require('expo-device');
        const Notifications: typeof import('expo-notifications') = require('expo-notifications');
        const Constants: typeof import('expo-constants') = require('expo-constants');

        const { data: { user } } = await supabase.auth.getUser();
        if (!mounted || !user || !Device.isDevice) return;

        if (Platform.OS === 'android') {
          await Notifications.setNotificationChannelAsync('circle', {
            name: 'Circle activity',
            importance: Notifications.AndroidImportance.DEFAULT,
          });
        }

        let permission = await Notifications.getPermissionsAsync();
        if (!permission.granted && permission.canAskAgain) {
          permission = await Notifications.requestPermissionsAsync();
        }
        if (!mounted || !permission.granted) return;

        const projectId = Constants.default.easConfig?.projectId ??
          (Constants.default.expoConfig?.extra?.eas?.projectId as string | undefined);
        if (!projectId) {
          console.warn('Circle push: EAS projectId missing; device not registered.');
          return;
        }

        const { data: { user: currentUser } } = await supabase.auth.getUser();
        if (!mounted || currentUser?.id !== user.id) return;

        const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
        if (!mounted) return;

        const { error } = await supabase.from('circle_push_tokens').upsert({
          user_id: user.id,
          expo_push_token: token,
          platform: Platform.OS,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id,expo_push_token' });
        if (error) console.warn('Circle push registration:', error.message);
      } catch (error) {
        // Push is optional; keep navigation and the rest of GOAL'D IN working.
        console.warn('Circle push registration unavailable:', error);
      }
    }

    void register();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN') setTimeout(() => { if (mounted) void register(); }, 0);
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, []);
}
