import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { supabase } from '@/lib/supabase';

export type CircleNotification = {
  id: string; kind: string; title: string; body: string | null;
  route: string | null; created_at: string; read_at: string | null;
};

export function useCircleUnreadCount() {
  const [count, setCount] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    async function refresh() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { if (active) setCount(0); return; }
      const { count: total, error } = await supabase.from('circle_notifications')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_id', user.id).is('read_at', null);
      if (active && !error) setCount(total || 0);
    }
    void refresh();
    const interval = setInterval(() => void refresh(), 30000);
    return () => { active = false; clearInterval(interval); };
  }, []));
  return count;
}
