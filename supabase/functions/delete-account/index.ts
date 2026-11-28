
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const url = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const admin = createClient(url, serviceKey, {
  auth: { persistSession: false },
});

async function deleteUserFiles(bucket: string, userId: string) {
  const storage = admin.storage.from(bucket);
  const prefix = `${userId}/`;

  while (true) {
    const { data, error } = await storage.list(userId, {
      limit: 100,
      offset: 0,
    });

    if (error) throw error;
    if (!data?.length) break;

    const files = data
      .filter((item) => item.id)
      .map((item) => prefix + item.name);

    if (!files.length) {
      throw new Error(`Unrecognized storage structure in ${bucket}`);
    }

    const { error: removeError } = await storage.remove(files);
    if (removeError) throw removeError;
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const token = req.headers.get('Authorization')?.replace(/^Bearer /i, '');

  if (!token) {
    return new Response('Unauthorized', { status: 401 });
  }

  const client = createClient(url, anonKey, {
    auth: { persistSession: false },
  });

  const { data, error } = await client.auth.getUser(token);

  if (error || !data.user) {
    return new Response('Unauthorized', { status: 401 });
  }

  const userId = data.user.id;
  let body: { confirmation?: string };

try {
  body = await req.json();
} catch {
  return new Response('Invalid request', { status: 400 });
}

if (body.confirmation !== 'DELETE') {
  return new Response('Deletion confirmation required', { status: 400 });
}

  try {
    await deleteUserFiles('win-photos', userId);
    await deleteUserFiles('circle-avatars', userId);

    const { error: deleteError } =
      await admin.auth.admin.deleteUser(userId);

    if (deleteError) throw deleteError;

    return Response.json({ deleted: true });
  } catch (error) {
    console.error('Account deletion failed', error);

    return Response.json(
      { deleted: false, error: 'Account deletion failed' },
      { status: 500 },
    );
  }
});
