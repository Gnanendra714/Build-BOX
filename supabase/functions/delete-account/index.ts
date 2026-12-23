// Bill Box — Account Deletion Edge Function
// Verifies the caller's Supabase JWT, removes private Storage files inside {uid}/,
// deletes user-scoped records (cascading via FK), and deletes the Auth user record.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const CORS_HEADERS = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function resolveAllowedOrigin(requestOrigin: string | undefined): string | undefined {
  if (!requestOrigin) return undefined;
  const configured = (Deno.env.get('APP_URL') || '').trim().replace(/\/+$/, '');
  if (!configured) return requestOrigin;
  try {
    const allowed = new URL(configured).origin;
    return requestOrigin === allowed ? requestOrigin : undefined;
  } catch {
    return undefined;
  }
}

function json(status: number, body: Record<string, unknown>, origin?: string): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...CORS_HEADERS,
  };
  const allowedOrigin = resolveAllowedOrigin(origin);
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers['Vary'] = 'Origin';
  }
  return new Response(JSON.stringify(body), { status, headers });
}

async function emptyUserFolder(
  admin: ReturnType<typeof createClient>,
  bucket: string,
  prefix: string
): Promise<void> {
  const filePaths: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data: items, error } = await admin.storage
      .from(bucket)
      .list(prefix, { limit: 1000, offset });
    if (error) {
      throw new Error(`Could not list ${bucket} objects: ${error.message}`);
    }
    if (!items?.length) break;

    for (const item of items) {
      const childPath = `${prefix}/${item.name}`;
      if (item.id === null) {
        await emptyUserFolder(admin, bucket, childPath);
      } else {
        filePaths.push(childPath);
      }
    }
    if (items.length < 1000) break;
  }

  for (let index = 0; index < filePaths.length; index += 1000) {
    const { error } = await admin.storage
      .from(bucket)
      .remove(filePaths.slice(index, index + 1000));
    if (error) {
      throw new Error(`Could not remove ${bucket} objects: ${error.message}`);
    }
  }
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin') || undefined;
  if (req.method === 'OPTIONS') {
    const allowedOrigin = resolveAllowedOrigin(origin);
    return new Response(null, {
      status: 204,
      headers: allowedOrigin
        ? { ...CORS_HEADERS, 'Access-Control-Allow-Origin': allowedOrigin, Vary: 'Origin' }
        : CORS_HEADERS,
    });
  }

  if (req.method !== 'POST') {
    return json(405, { error: 'Method not allowed' }, origin);
  }

  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return json(401, { error: 'Missing bearer token' }, origin);
  }

  const body = await req.json().catch(() => ({} as Record<string, unknown>));
  if (body?.confirmation !== 'DELETE') {
    return json(400, { error: 'Explicit DELETE confirmation required' }, origin);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(500, { error: 'Server environment is incomplete' }, origin);
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userErr } = await callerClient.auth.getUser();
  if (userErr || !userData?.user) {
    return json(401, { error: 'Invalid or expired session' }, origin);
  }

  const userId = userData.user.id;
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Clean up private storage objects first
  try {
    await Promise.all([
      emptyUserFolder(admin, 'receipts', userId),
      emptyUserFolder(admin, 'avatars', userId),
    ]);
  } catch (error) {
    return json(
      500,
      {
        error:
          error instanceof Error
            ? error.message
            : 'Could not clean up account storage.',
      },
      origin
    );
  }

  // Delete the auth user; FK ON DELETE CASCADE removes all associated database rows
  const { error: deleteErr } = await admin.auth.admin.deleteUser(userId);
  if (deleteErr) {
    return json(500, { error: deleteErr.message }, origin);
  }

  return json(200, { ok: true, deletedUserId: userId }, origin);
});
