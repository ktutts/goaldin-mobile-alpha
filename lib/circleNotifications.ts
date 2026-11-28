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
    setCount(0);
    async function refresh() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { if (active) setCount(0); return; }
      const { count: total, error } = await supabase.from('circle_notifications')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_id', user.id).is('read_at', null);
      if (active) setCount(error ? 0 : total || 0);
    }
    const safeRefresh=()=>void refresh().catch(()=>{if(active)setCount(0);});
    safeRefresh();
    const interval = setInterval(safeRefresh, 30000);
    return () => { active = false; clearInterval(interval); };
  }, []));
  return count;
}
