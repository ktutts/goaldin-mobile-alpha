import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const url = Deno.env.get('SUPABASE_URL')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const webhookSecret = Deno.env.get('CIRCLE_PUSH_WEBHOOK_SECRET');
const db = createClient(url, serviceKey, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (!webhookSecret || req.headers.get('x-circle-push-secret') !== webhookSecret)
    return new Response('Unauthorized', { status: 401 });
  let payload: { type?: string; table?: string; record?: { id?: string } };
  try { payload = await req.json(); } catch { return new Response('Invalid JSON', { status: 400 }); }
  if (payload.type !== 'INSERT' || payload.table !== 'circle_notifications' || !payload.record?.id)
    return new Response('Ignored', { status: 200 });
  const id = payload.record.id;
  const { data: claimed, error: claimError } = await db.rpc('claim_circle_push', { p_id: id });
  if (claimError) return new Response('Claim error', { status: 500 });
  if (!claimed?.length) return new Response('Already processed', { status: 200 });
  const notification = claimed[0];
  try {
    const { data: tokens, error: tokenError } = await db.from('circle_push_tokens')
      .select('expo_push_token').eq('user_id', notification.recipient_id);
    if (tokenError) throw tokenError;
    const messages = (tokens || []).filter(t => /^ExponentPushToken\[|^ExpoPushToken\[/.test(t.expo_push_token))
      .map(t => ({ to: t.expo_push_token, title: notification.title,
        body: notification.body || 'You have new Circle activity.',
        sound: 'default', channelId: 'circle', data: { route: '/circle', notificationId: id } }));
    if (!messages.length) {
      const { error } = await db.rpc('finish_circle_push', {
        p_id: id,
        p_success: false
      });
      if (error) throw error;
      return Response.json({
        accepted: 0,
        reason: 'no_registered_devices'
      });
    }

    if (messages.length) {
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(messages),
      });
      if (!response.ok) throw new Error(`Expo HTTP ${response.status}`);
      const json = await response.json();
      const tickets = Array.isArray(json.data) ? json.data : [json.data];
      if (tickets.length !== messages.length ||
          tickets.some((ticket: { status?: string }) => ticket?.status !== 'ok'))
        throw new Error('Expo rejected one or more push tickets');
    }
    const { error: finishError } = await db.rpc(
      'finish_circle_push',
      { p_id: id, p_success: true }
    );
    if (finishError) throw finishError;
    return Response.json({ accepted: messages.length });
  } catch (error) {
    await db.rpc('finish_circle_push', { p_id: id, p_success: false });
    console.error('Circle push dispatch failed', error);
    return new Response('Dispatch failed', { status: 500 });
  }
});
