import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS [SEC]: ${name}`);
}

const rootDir = process.cwd();

function readAllFiles(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...readAllFiles(full, exts));
    } else if (exts.some((e) => entry.name.endsWith(e))) {
      results.push(full);
    }
  }
  return results;
}

test('No Firebase files, packages, or leftover functions/ artifacts exist', () => {
  const forbiddenPaths = [
    '.firebaserc',
    'firebase.json',
    'firebase-applet-config.json',
    'firebase-blueprint.json',
    'firestore.rules',
    'firestore.indexes.json',
    'storage.rules',
    'src/firebase.ts',
    'public/firebase-messaging-sw.js',
    'functions',
  ];
  for (const rel of forbiddenPaths) {
    assert.equal(fs.existsSync(path.join(rootDir, rel)), false, `Forbidden Firebase path exists: ${rel}`);
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  for (const dep of Object.keys(allDeps)) {
    assert.equal(/firebase/i.test(dep), false, `Firebase dependency still present: ${dep}`);
  }
  assert.ok(allDeps['@supabase/supabase-js'], 'Missing @supabase/supabase-js dependency');
});

test('Client source has no hardcoded secrets, unsafe DOM sinks, or raw /src/assets paths', () => {
  const clientFiles = [
    ...readAllFiles(path.join(rootDir, 'src'), ['.ts', '.tsx']),
    ...readAllFiles(path.join(rootDir, 'public'), ['.js']),
  ];
  for (const file of clientFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(rootDir, file);
    assert.equal(/dangerouslySetInnerHTML|\.innerHTML\s*=|\.outerHTML\s*=|document\.write\(|eval\(/.test(content), false, `Unsafe DOM sink in ${rel}`);
    assert.equal(/sb_secret_|SUPABASE_SERVICE_ROLE_KEY|service_role\s*[:=]/.test(content), false, `Server secret reference in client file ${rel}`);
    assert.equal(/["']\/src\/assets\//.test(content), false, `Unbundled /src/assets/ string path in ${rel}`);
    assert.equal(/["']AIza[0-9A-Za-z_-]{20,}|["']re_[0-9A-Za-z_-]{20,}|["']sk-[0-9A-Za-z_-]{20,}/.test(content), false, `Hardcoded API key pattern in ${rel}`);
  }
});

test('All 13 Supabase tables enforce RLS, owner scoping, and private storage buckets', () => {
  const baseSql = fs.readFileSync(
    path.join(rootDir, 'supabase/migrations/20261222000100_billbox_base_schema.sql'),
    'utf8'
  );
  const alterSql = fs.readFileSync(
    path.join(rootDir, 'supabase/migrations/20261222000200_billbox_safe_alter_existing.sql'),
    'utf8'
  );
  const rlsSql = fs.readFileSync(
    path.join(rootDir, 'supabase/migrations/20261222000300_billbox_rls_and_storage.sql'),
    'utf8'
  );

  const tables = [
    'profiles',
    'notification_preferences',
    'products',
    'receipts',
    'warranties',
    'emis',
    'emi_payments',
    'credit_cards',
    'card_payments',
    'payment_history',
    'notification_states',
    'notifications',
    'push_subscriptions',
  ];

  for (const tbl of tables) {
    assert.ok(baseSql.includes(`create table if not exists public.${tbl}`), `Missing table ${tbl}`);
    assert.ok(rlsSql.includes(`alter table public.${tbl} enable row level security;`), `RLS missing for ${tbl}`);
    assert.ok(rlsSql.includes(`public.${tbl}`), `Missing grants/revoke for ${tbl}`);
  }

  assert.ok(rlsSql.includes('from anon;'), 'Missing revoke from anon');
  assert.ok(rlsSql.includes('auth.uid() = user_id'), 'Missing owner check');
  assert.ok(rlsSql.includes("(storage.foldername(name))[1] = auth.uid()::text"), 'Missing folder-scoped storage RLS');
  assert.ok(alterSql.includes("alter table if exists public.notification_preferences"), 'Safe alter migration must patch notification_preferences');
  assert.ok(alterSql.includes("notify pgrst, 'reload schema';"), 'Safe alter migration must reload PostgREST schema cache');
});

test('Credit card module enforces strictly last 4 digits (never CVV/PIN/full card number)', () => {
  const cardModal = fs.readFileSync(path.join(rootDir, 'src/components/CreditCardFormModal.tsx'), 'utf8');
  const ctx = fs.readFileSync(path.join(rootDir, 'src/context/BillBoxContext.tsx'), 'utf8');
  assert.ok(cardModal.includes('maxLength={4}'), 'Card lastFour input must enforce maxLength={4}');
  assert.equal(/id="card-cvv"|id="card-pin"|name="cvv"|name="pin"/i.test(cardModal), false, 'Card form must never request CVV or PIN');
  assert.ok(ctx.includes('rawDigits.length !== 4'), 'Context must reject card inputs that are not exactly 4 digits');
});

test('Account deletion Edge Function requires JWT, DELETE confirmation, and recursively cleans storage', () => {
  const fn = fs.readFileSync(path.join(rootDir, 'supabase/functions/delete-account/index.ts'), 'utf8');
  assert.ok(fn.includes("body?.confirmation !== 'DELETE'"), 'Missing explicit DELETE confirmation check');
  assert.ok(fn.includes('callerClient.auth.getUser()'), 'Missing JWT verification');
  assert.ok(fn.includes('item.id === null'), 'Storage cleanup must recurse into subfolders');
  assert.ok(fn.includes('resolveAllowedOrigin'), 'CORS must respect configured APP_URL');
});

test('Policy reconciliation migration safely handles billbox_owner_access without dropping data', () => {
  const sql = fs.readFileSync(
    path.join(rootDir, 'supabase/migrations/20261223000100_billbox_reconcile_policies_and_push.sql'),
    'utf8'
  );
  assert.ok(sql.includes("policyname = 'billbox_owner_access'"), 'Must inspect billbox_owner_access');
  assert.ok(sql.includes('create table if not exists public.push_subscriptions'), 'Must ensure push_subscriptions');
  assert.ok(sql.includes("public = false"), 'Storage buckets must stay private');
  assert.ok(sql.includes("notify pgrst, 'reload schema';"), 'Must reload schema cache');
  assert.equal(/\bdrop\s+table\b|\btruncate\s+table\b/i.test(sql), false, 'Must never drop or truncate user tables');
});

test('Schema reconciliation preserves RLS and safely converts related IDs to UUIDs', () => {
  const sql = fs.readFileSync(
    path.join(rootDir, 'supabase/migrations/20261223000200_billbox_products_schema_reconciliation.sql'),
    'utf8'
  );
  assert.ok(sql.includes('billbox_uuid_from_legacy'), 'Legacy text IDs must map deterministically');
  assert.ok(sql.includes("('receipts', 'product_id', 'products')"), 'Receipt FK must use the product UUID mapping');
  assert.ok(sql.includes("('emi_payments', 'emi_id', 'emis')"), 'EMI payment FK must use the EMI UUID mapping');
  assert.ok(sql.includes("('card_payments', 'card_id', 'credit_cards')"), 'Card payment FK must use the card UUID mapping');
  assert.ok(sql.includes('total_installments'), 'Both EMI installment spellings must be retained');
  assert.ok(sql.includes('product_name') && sql.includes('purchase_price') && sql.includes('seller'));
  assert.equal(/\bdisable\s+row\s+level\s+security\b|\bdrop\s+table\b|\btruncate\s+table\b/i.test(sql), false);
});

test('Scheduled reminder Edge Function implements real server-side Web Push delivery and stale cleanup', () => {
  const fn = fs.readFileSync(
    path.join(rootDir, 'supabase/functions/dispatch-reminders/index.ts'),
    'utf8'
  );
  assert.ok(fn.includes("npm:web-push"), 'Must use standards-based web-push library');
  assert.ok(fn.includes('webpush.sendNotification'), 'Must deliver Web Push payloads server-side');
  assert.ok(fn.includes('staleEndpoints'), 'Must remove expired 404/410 subscriptions');
  assert.ok(fn.includes('computeDeliveryStatus'), 'Must compute combined delivery status');
  assert.equal(fn.includes("const pushStatus: 'sent' | 'skipped' | 'failed' = 'skipped';"), false, 'Must not hardcode skipped push status');
});

test('Account deletion aborts if recursive storage cleanup fails', () => {
  const fn = fs.readFileSync(
    path.join(rootDir, 'supabase/functions/delete-account/index.ts'),
    'utf8'
  );
  assert.ok(fn.includes('{ limit: 1000, offset }'), 'Storage listing must paginate');
  assert.ok(fn.includes('Could not remove ${bucket} objects'), 'Storage removal errors must be surfaced');
  assert.ok(fn.indexOf('await Promise.all([') < fn.indexOf('admin.auth.admin.deleteUser(userId)'));
  assert.ok(fn.includes('catch (error) {'), 'Cleanup failures must prevent auth deletion');
});

console.log(`\nAll ${passed} Bill Box security & static verification tests passed.`);
