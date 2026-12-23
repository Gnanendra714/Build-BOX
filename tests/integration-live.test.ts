import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

function loadEnvLocal(): Record<string, string> {
  const env: Record<string, string> = {};
  const envPath = path.join(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#') || !line.includes('=')) continue;
      const idx = line.indexOf('=');
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      env[k] = v;
    }
  }
  return { ...env, ...(process.env as Record<string, string>) };
}

const env = loadEnvLocal();
const supabaseUrl = (env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const publishableKey =
  env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || '';

if (!supabaseUrl || !publishableKey) {
  console.log('BLOCKED: VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY not configured.');
  process.exit(0);
}

let passed = 0;
let blocked = 0;
let failed = 0;

async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS [INT]: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL [INT]: ${name} -> ${err instanceof Error ? err.message : String(err)}`);
  }
}

function headers(token?: string): Record<string, string> {
  return {
    apikey: publishableKey,
    Authorization: `Bearer ${token || publishableKey}`,
  };
}

// Minimal valid 1x1 PNG bytes for Storage upload tests
const TINY_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64'
  )
);

const TABLES = [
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
];

async function run() {
  let mailerAutoconfirm = false;

  await check('Live Supabase Auth settings endpoint responds with email auth enabled', async () => {
    const res = await fetch(`${supabaseUrl}/auth/v1/settings`, { headers: headers() });
    assert.equal(res.status, 200, `Expected 200, got ${res.status}`);
    const body = (await res.json()) as {
      external?: { email?: boolean; google?: boolean };
      mailer_autoconfirm?: boolean;
      disable_signup?: boolean;
    };
    assert.equal(body.external?.email, true, 'Email auth should be enabled');
    mailerAutoconfirm = Boolean(body.mailer_autoconfirm);
    console.log(
      `   INFO: google=${Boolean(body.external?.google)}, disable_signup=${Boolean(
        body.disable_signup
      )}, mailer_autoconfirm=${mailerAutoconfirm}`
    );
  });

  for (const tbl of TABLES) {
    await check(`Anon access is denied on public.${tbl}`, async () => {
      const res = await fetch(`${supabaseUrl}/rest/v1/${tbl}?select=*&limit=1`, {
        headers: headers(),
      });
      assert.equal(res.status, 401, `Expected HTTP 401 for anon on ${tbl}, got ${res.status}`);
      const json = (await res.json()) as { code?: string };
      assert.equal(json.code, '42501', `Expected 42501 permission denied on ${tbl}, got ${json.code}`);
    });
  }

  // push_subscriptions table check (reported honestly as BLOCKED until reconciliation migration runs)
  const pushRes = await fetch(`${supabaseUrl}/rest/v1/push_subscriptions?select=*&limit=1`, {
    headers: headers(),
  });
  let pushTableExists = false;
  if (pushRes.status === 404) {
    blocked += 1;
    console.log(
      'BLOCKED [INT]: public.push_subscriptions missing on live DB (PGRST205). Run supabase/migrations/20261223000100_billbox_reconcile_policies_and_push.sql.'
    );
  } else if (pushRes.status === 401) {
    pushTableExists = true;
    passed += 1;
    console.log('PASS [INT]: Anon access is denied on public.push_subscriptions');
  } else {
    failed += 1;
    console.error(`FAIL [INT]: Unexpected status ${pushRes.status} on public.push_subscriptions`);
  }

  // Storage buckets check
  const bucketStatus: Record<string, boolean> = { receipts: false, avatars: false };
  for (const bucket of ['receipts', 'avatars']) {
    const bRes = await fetch(`${supabaseUrl}/storage/v1/bucket/${bucket}`, {
      headers: headers(),
    });
    if (bRes.status === 200) {
      const bJson = (await bRes.json()) as { public?: boolean };
      if (bJson.public === true) {
        failed += 1;
        console.error(`FAIL [INT]: Storage bucket '${bucket}' MUST be private!`);
      } else {
        bucketStatus[bucket] = true;
        passed += 1;
        console.log(`PASS [INT]: Storage bucket '${bucket}' exists and is private`);
      }
    } else {
      blocked += 1;
      console.log(
        `BLOCKED [INT]: Private storage bucket '${bucket}' not visible/created yet (HTTP ${bRes.status}). Run supabase/migrations/20261223000100_billbox_reconcile_policies_and_push.sql.`
      );
    }
  }

  // Edge Function deployment & unauthorized access probes
  const dispatchProbe = await fetch(`${supabaseUrl}/functions/v1/dispatch-reminders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  }).catch(() => null);
  if (!dispatchProbe || dispatchProbe.status === 404) {
    blocked += 1;
    console.log(
      'BLOCKED [INT]: Edge Function dispatch-reminders not deployed yet. Deploy via: supabase functions deploy dispatch-reminders --no-verify-jwt'
    );
  } else if (dispatchProbe.status === 401) {
    passed += 1;
    console.log('PASS [INT]: dispatch-reminders rejects unauthorized calls without valid x-cron-secret');
  } else {
    failed += 1;
    console.error(`FAIL [INT]: dispatch-reminders returned unexpected HTTP ${dispatchProbe.status} without secret`);
  }

  if (env.QA_CRON_SECRET && dispatchProbe && dispatchProbe.status === 401) {
    await check('dispatch-reminders responds cleanly with valid QA_CRON_SECRET', async () => {
      const res = await fetch(`${supabaseUrl}/functions/v1/dispatch-reminders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cron-secret': env.QA_CRON_SECRET,
        },
        body: '{}',
      });
      assert.equal(res.status, 200, `Expected 200 from dispatch-reminders, got ${res.status}`);
      const json = (await res.json()) as { ok?: boolean };
      assert.equal(json.ok, true, 'Expected ok: true from dispatch-reminders');
    });
  } else if (dispatchProbe && dispatchProbe.status === 401) {
    blocked += 1;
    console.log('BLOCKED [INT]: Authorized dispatch-reminders smoke test requires QA_CRON_SECRET.');
  }

  // Authenticated CRUD, two-user isolation, payments dedup, Storage, and push tests
  const jwtA = env.QA_USER_A_JWT;
  const jwtB = env.QA_USER_B_JWT;
  if (!jwtA || !jwtB) {
    blocked += 1;
    console.log(
      `BLOCKED [INT]: Live authenticated CRUD, EMI/card payment dedup, two-user isolation, and private Storage tests require QA_USER_A_JWT and QA_USER_B_JWT (mailer_autoconfirm=${mailerAutoconfirm}).`
    );
  } else {
    const meARes = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: headers(jwtA) });
    const meBRes = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: headers(jwtB) });
    assert.equal(meARes.status, 200, 'QA_USER_A_JWT invalid or expired');
    assert.equal(meBRes.status, 200, 'QA_USER_B_JWT invalid or expired');
    const userA = (await meARes.json()) as { id: string };
    const userB = (await meBRes.json()) as { id: string };
    assert.notEqual(userA.id, userB.id, 'QA_USER_A_JWT and QA_USER_B_JWT must belong to different users');

    const runTag = randomUUID();
    const prodId = randomUUID();
    const warId = randomUUID();
    const receiptId = randomUUID();
    const emiId = randomUUID();
    const emiPayId = randomUUID();
    const cardId = randomUUID();
    const cardPayId = randomUUID();
    const notifId = `QA_TEST_notif_${runTag}`;
    const storagePath = `${userA.id}/${prodId}/QA_TEST_receipt.png`;

    await check('Authenticated CRUD & User A/B isolation on products, warranties, and notifications', async () => {
      try {
        const createProd = await fetch(`${supabaseUrl}/rest/v1/products`, {
          method: 'POST',
          headers: { ...headers(jwtA), 'Content-Type': 'application/json', Prefer: 'return=representation' },
          body: JSON.stringify({
            id: prodId,
            user_id: userA.id,
            name: 'QA_TEST_Laptop',
            product_name: 'QA_TEST_Laptop',
            category: 'Electronics',
            brand: 'QA_TEST_Brand',
            purchase_date: '2026-12-01',
            price: 125000,
            purchase_price: 125000,
            shop_name: 'QA_TEST_Seller',
            seller: 'QA_TEST_Seller',
            warranty_duration: 12,
            warranty_unit: 'months',
            warranty_months: 12,
            warranty_start_date: '2026-12-01',
            warranty_expiry_date: '2027-12-01',
          }),
        });
        assert.ok(createProd.status === 201 || createProd.status === 200, `Create product failed: ${createProd.status}`);
        const productRowRes = await fetch(
          `${supabaseUrl}/rest/v1/products?id=eq.${prodId}&select=name,product_name,price,purchase_price,shop_name,seller`,
          { headers: headers(jwtA) },
        );
        assert.equal(productRowRes.status, 200);
        const productRows = (await productRowRes.json()) as {
          name: string;
          product_name: string;
          price: number;
          purchase_price: number;
          shop_name: string;
          seller: string;
        }[];
        assert.equal(productRows[0]?.name, productRows[0]?.product_name);
        assert.equal(productRows[0]?.price, productRows[0]?.purchase_price);
        assert.equal(productRows[0]?.shop_name, productRows[0]?.seller);

        const invalidWarranty = await fetch(`${supabaseUrl}/rest/v1/warranties`, {
          method: 'POST',
          headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: randomUUID(),
            user_id: userA.id,
            product_id: randomUUID(),
            start_date: '2026-12-01',
            duration: 12,
            unit: 'months',
            months: 12,
            expiry_date: '2027-12-01',
          }),
        });
        assert.ok(
          invalidWarranty.status >= 400 && invalidWarranty.status < 500,
          `Warranty with a missing product must fail its foreign key: ${invalidWarranty.status}`,
        );

        const createWar = await fetch(`${supabaseUrl}/rest/v1/warranties`, {
          method: 'POST',
          headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: warId,
            user_id: userA.id,
            product_id: prodId,
            start_date: '2026-12-01',
            duration: 12,
            unit: 'months',
            months: 12,
            expiry_date: '2027-12-01',
            notes: 'QA_TEST',
          }),
        });
        assert.ok(createWar.status === 201 || createWar.status === 200, `Create warranty failed: ${createWar.status}`);

        const createReceipt = await fetch(`${supabaseUrl}/rest/v1/receipts`, {
          method: 'POST',
          headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: receiptId,
            user_id: userA.id,
            product_id: prodId,
            storage_path: storagePath,
            file_path: storagePath,
            file_name: 'QA_TEST_receipt.png',
            mime_type: 'image/png',
            size_bytes: TINY_PNG.byteLength,
            file_size: TINY_PNG.byteLength,
            is_primary: true,
          }),
        });
        assert.ok(createReceipt.status === 201 || createReceipt.status === 200, `Create receipt metadata failed: ${createReceipt.status}`);
        if (bucketStatus.receipts) {
          const receiptUpload = await fetch(
            `${supabaseUrl}/storage/v1/object/receipts/${storagePath}`,
            {
              method: 'POST',
              headers: {
                ...headers(jwtA),
                'Content-Type': 'image/png',
                'x-upsert': 'true',
              },
              body: TINY_PNG,
            },
          );
          assert.ok(
            receiptUpload.status === 200 || receiptUpload.status === 201,
            `Receipt object upload failed: ${receiptUpload.status}`,
          );
        }

        const createNotif = await fetch(`${supabaseUrl}/rest/v1/notifications`, {
          method: 'POST',
          headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: notifId,
            user_id: userA.id,
            category: 'warranty',
            reminder_type: 'd7',
            title: 'QA_TEST_Reminder',
            message: 'QA_TEST_Message',
            related_name: 'QA_TEST_Laptop',
            target_section: 'warranties',
            target_id: prodId,
            due_date: '2027-12-01',
          }),
        });
        assert.ok(createNotif.status === 201 || createNotif.status === 200, `Create notification failed: ${createNotif.status}`);

        // User B must see 0 rows and modify/delete 0 rows
        for (const [tbl, id] of [
          ['products', prodId],
          ['warranties', warId],
          ['receipts', receiptId],
          ['notifications', notifId],
        ] as const) {
          const readB = await fetch(`${supabaseUrl}/rest/v1/${tbl}?id=eq.${id}`, { headers: headers(jwtB) });
          assert.equal(readB.status, 200);
          assert.equal(((await readB.json()) as unknown[]).length, 0, `User B must NOT read User A row in ${tbl}`);

          const delB = await fetch(`${supabaseUrl}/rest/v1/${tbl}?id=eq.${id}`, {
            method: 'DELETE',
            headers: { ...headers(jwtB), Prefer: 'return=representation' },
          });
          assert.equal(((await delB.json()) as unknown[]).length, 0, `User B must NOT delete User A row in ${tbl}`);
        }

        const patchB = await fetch(`${supabaseUrl}/rest/v1/products?id=eq.${prodId}`, {
          method: 'PATCH',
          headers: { ...headers(jwtB), 'Content-Type': 'application/json', Prefer: 'return=representation' },
          body: JSON.stringify({ name: 'UNAUTHORIZED_EDIT' }),
        });
        assert.equal(((await patchB.json()) as unknown[]).length, 0, 'User B must NOT update User A product');

        // Profile isolation: User B must NOT read User A profile
        const profB = await fetch(`${supabaseUrl}/rest/v1/profiles?id=eq.${userA.id}`, {
          headers: headers(jwtB),
        });
        assert.equal(profB.status, 200);
        assert.equal(((await profB.json()) as unknown[]).length, 0, 'User B must NOT read User A profile (check billbox_owner_access!)');

        const profileA = await fetch(
          `${supabaseUrl}/rest/v1/profiles?id=eq.${userA.id}&select=display_name`,
          { headers: headers(jwtA) },
        );
        assert.equal(profileA.status, 200);
        const profileRows = (await profileA.json()) as { display_name: string }[];
        assert.equal(profileRows.length, 1, 'User A must read their own profile');
        const originalDisplayName = profileRows[0].display_name;
        try {
          const updateProfile = await fetch(
            `${supabaseUrl}/rest/v1/profiles?id=eq.${userA.id}`,
            {
              method: 'PATCH',
              headers: {
                ...headers(jwtA),
                'Content-Type': 'application/json',
                Prefer: 'return=representation',
              },
              body: JSON.stringify({ display_name: `QA_TEST_${runTag}` }),
            },
          );
          assert.equal(updateProfile.status, 200, 'User A must update their own profile');
          assert.equal(
            ((await updateProfile.json()) as unknown[]).length,
            1,
            'Profile update must affect exactly the owner row',
          );
        } finally {
          const restoreProfile = await fetch(
            `${supabaseUrl}/rest/v1/profiles?id=eq.${userA.id}`,
            {
              method: 'PATCH',
              headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
              body: JSON.stringify({ display_name: originalDisplayName }),
            },
          );
          assert.equal(restoreProfile.status, 204, 'QA profile name must be restored');
        }
      } finally {
        if (bucketStatus.receipts) {
          await fetch(`${supabaseUrl}/storage/v1/object/receipts/${storagePath}`, {
            method: 'DELETE',
            headers: headers(jwtA),
          }).catch(() => undefined);
        }
        await fetch(`${supabaseUrl}/rest/v1/notifications?id=eq.${notifId}`, { method: 'DELETE', headers: headers(jwtA) }).catch(() => undefined);
        await fetch(`${supabaseUrl}/rest/v1/receipts?id=eq.${receiptId}`, { method: 'DELETE', headers: headers(jwtA) }).catch(() => undefined);
        await fetch(`${supabaseUrl}/rest/v1/warranties?id=eq.${warId}`, { method: 'DELETE', headers: headers(jwtA) }).catch(() => undefined);
        await fetch(`${supabaseUrl}/rest/v1/products?id=eq.${prodId}`, { method: 'DELETE', headers: headers(jwtA) }).catch(() => undefined);
      }
    });

    await check('EMI & Credit Card payment CRUD, deduplication constraints, and isolation', async () => {
      try {
        const emiRes = await fetch(`${supabaseUrl}/rest/v1/emis`, {
          method: 'POST',
          headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: emiId,
            user_id: userA.id,
            loan_name: 'QA_TEST_Loan',
            lender_name: 'QA_TEST_Bank',
            total_loan_amount: 12000,
            monthly_amount: 1000,
            start_date: '2026-12-01',
            first_due_date: '2026-12-15',
            due_day: 15,
            end_date: '2027-11-15',
            total_instalments: 12,
            total_installments: 12,
            paid_instalments: 1,
            last_paid_cycle: '2026-12',
            status: 'active',
          }),
        });
        assert.ok(emiRes.status === 201 || emiRes.status === 200, `Create EMI failed: ${emiRes.status}`);

        const ep1 = await fetch(`${supabaseUrl}/rest/v1/emi_payments`, {
          method: 'POST',
          headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: emiPayId,
            user_id: userA.id,
            emi_id: emiId,
            instalment_number: 1,
            cycle_key: '2026-12',
            amount: 1000,
            paid_date: '2026-12-15',
          }),
        });
        assert.ok(ep1.status === 201 || ep1.status === 200, `First EMI payment failed: ${ep1.status}`);

        const invalidHistory = await fetch(`${supabaseUrl}/rest/v1/payment_history`, {
          method: 'POST',
          headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: randomUUID(),
            user_id: userA.id,
            source_type: 'emi',
            source_id: randomUUID(),
            title: 'QA_TEST_Invalid_Source',
            amount: 1000,
            cycle_key: '2026-12',
            instalment_number: 1,
            paid_date: '2026-12-15',
          }),
        });
        assert.ok(
          invalidHistory.status >= 400 && invalidHistory.status < 500,
          `Payment history with a missing source must fail: ${invalidHistory.status}`,
        );

        const emiHistory = await fetch(`${supabaseUrl}/rest/v1/payment_history`, {
          method: 'POST',
          headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: emiPayId,
            user_id: userA.id,
            source_type: 'emi',
            source_id: emiId,
            title: 'QA_TEST_Loan',
            amount: 1000,
            cycle_key: '2026-12',
            instalment_number: 1,
            paid_date: '2026-12-15',
          }),
        });
        assert.ok(emiHistory.status === 201 || emiHistory.status === 200, `EMI history insert failed: ${emiHistory.status}`);

        const epDup = await fetch(`${supabaseUrl}/rest/v1/emi_payments`, {
          method: 'POST',
          headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: randomUUID(),
            user_id: userA.id,
            emi_id: emiId,
            instalment_number: 1,
            cycle_key: '2026-12',
            amount: 1000,
            paid_date: '2026-12-15',
          }),
        });
        assert.equal(epDup.status, 409, `Duplicate EMI instalment must be rejected with 409, got ${epDup.status}`);

        const cardRes = await fetch(`${supabaseUrl}/rest/v1/credit_cards`, {
          method: 'POST',
          headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: cardId,
            user_id: userA.id,
            bank_name: 'QA_TEST_Bank',
            card_network: 'RuPay',
            nickname: 'QA_TEST_Card',
            last_four: '4321',
            statement_day: 1,
            billing_cycle_day: 1,
            due_day: 20,
            outstanding_amount: 5000,
            minimum_due_amount: 500,
            last_paid_cycle: '2026-12',
          }),
        });
        assert.ok(cardRes.status === 201 || cardRes.status === 200, `Create card failed: ${cardRes.status}`);

        const cp1 = await fetch(`${supabaseUrl}/rest/v1/card_payments`, {
          method: 'POST',
          headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: cardPayId,
            user_id: userA.id,
            card_id: cardId,
            cycle_key: '2026-12',
            amount: 5000,
            paid_date: '2026-12-15',
          }),
        });
        assert.ok(cp1.status === 201 || cp1.status === 200, `First card payment failed: ${cp1.status}`);

        const cardHistory = await fetch(`${supabaseUrl}/rest/v1/payment_history`, {
          method: 'POST',
          headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: cardPayId,
            user_id: userA.id,
            source_type: 'credit_card',
            source_id: cardId,
            title: 'QA_TEST_Card',
            amount: 5000,
            cycle_key: '2026-12',
            instalment_number: 0,
            paid_date: '2026-12-15',
          }),
        });
        assert.ok(cardHistory.status === 201 || cardHistory.status === 200, `Card history insert failed: ${cardHistory.status}`);

        const cpDup = await fetch(`${supabaseUrl}/rest/v1/card_payments`, {
          method: 'POST',
          headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: randomUUID(),
            user_id: userA.id,
            card_id: cardId,
            cycle_key: '2026-12',
            amount: 5000,
            paid_date: '2026-12-15',
          }),
        });
        assert.equal(cpDup.status, 409, `Duplicate card cycle payment must be rejected with 409, got ${cpDup.status}`);

        const emiReadB = await fetch(`${supabaseUrl}/rest/v1/emis?id=eq.${emiId}`, { headers: headers(jwtB) });
        assert.equal(((await emiReadB.json()) as unknown[]).length, 0, 'User B must NOT read User A EMI');
        const cardReadB = await fetch(`${supabaseUrl}/rest/v1/credit_cards?id=eq.${cardId}`, { headers: headers(jwtB) });
        assert.equal(((await cardReadB.json()) as unknown[]).length, 0, 'User B must NOT read User A card');
      } finally {
        await fetch(`${supabaseUrl}/rest/v1/payment_history?id=in.(${emiPayId},${cardPayId})`, { method: 'DELETE', headers: headers(jwtA) }).catch(() => undefined);
        await fetch(`${supabaseUrl}/rest/v1/emi_payments?id=eq.${emiPayId}`, { method: 'DELETE', headers: headers(jwtA) }).catch(() => undefined);
        await fetch(`${supabaseUrl}/rest/v1/emis?id=eq.${emiId}`, { method: 'DELETE', headers: headers(jwtA) }).catch(() => undefined);
        await fetch(`${supabaseUrl}/rest/v1/card_payments?id=eq.${cardPayId}`, { method: 'DELETE', headers: headers(jwtA) }).catch(() => undefined);
        await fetch(`${supabaseUrl}/rest/v1/credit_cards?id=eq.${cardId}`, { method: 'DELETE', headers: headers(jwtA) }).catch(() => undefined);
      }
    });

    if (bucketStatus.receipts) {
      await check('Private receipts Storage enforces owner upload, signed URL, and cross-user denial', async () => {
        try {
          const uploadRes = await fetch(`${supabaseUrl}/storage/v1/object/receipts/${storagePath}`, {
            method: 'POST',
            headers: {
              ...headers(jwtA),
              'Content-Type': 'image/png',
              'x-upsert': 'true',
            },
            body: TINY_PNG,
          });
          assert.ok(uploadRes.status === 200 || uploadRes.status === 201, `Owner upload failed: ${uploadRes.status}`);

          const signRes = await fetch(`${supabaseUrl}/storage/v1/object/sign/receipts/${storagePath}`, {
            method: 'POST',
            headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
            body: JSON.stringify({ expiresIn: 60 }),
          });
          assert.equal(signRes.status, 200, `Owner signed URL failed: ${signRes.status}`);

          const downloadB = await fetch(`${supabaseUrl}/storage/v1/object/authenticated/receipts/${storagePath}`, {
            headers: headers(jwtB),
          });
          assert.ok(downloadB.status === 400 || downloadB.status === 403 || downloadB.status === 404, `User B must NOT download User A receipt, got ${downloadB.status}`);

          const deleteB = await fetch(`${supabaseUrl}/storage/v1/object/receipts/${storagePath}`, {
            method: 'DELETE',
            headers: headers(jwtB),
          });
          assert.ok(deleteB.status === 400 || deleteB.status === 403 || deleteB.status === 404, `User B must NOT delete User A receipt, got ${deleteB.status}`);
        } finally {
          await fetch(`${supabaseUrl}/storage/v1/object/receipts/${storagePath}`, {
            method: 'DELETE',
            headers: headers(jwtA),
          }).catch(() => undefined);
        }
      });
    } else {
      blocked += 1;
      console.log('BLOCKED [INT]: Authenticated Storage upload/isolation test skipped because receipts bucket is missing.');
    }

    if (pushTableExists) {
      await check('push_subscriptions enforces owner-only access', async () => {
        const endpoint = `https://fcm.googleapis.com/fcm/send/QA_TEST_${runTag}`;
        try {
          const ins = await fetch(`${supabaseUrl}/rest/v1/push_subscriptions`, {
            method: 'POST',
            headers: { ...headers(jwtA), 'Content-Type': 'application/json' },
            body: JSON.stringify({
              user_id: userA.id,
              endpoint,
              p256dh: 'QA_TEST_P256DH',
              auth: 'QA_TEST_AUTH',
              user_agent: 'QA_TEST',
            }),
          });
          assert.ok(ins.status === 201 || ins.status === 200, `Push sub insert failed: ${ins.status}`);

          const readB = await fetch(`${supabaseUrl}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`, {
            headers: headers(jwtB),
          });
          assert.equal(((await readB.json()) as unknown[]).length, 0, 'User B must NOT read User A push subscription');
        } finally {
          await fetch(`${supabaseUrl}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`, {
            method: 'DELETE',
            headers: headers(jwtA),
          }).catch(() => undefined);
        }
      });
    } else {
      blocked += 1;
      console.log('BLOCKED [INT]: Authenticated push_subscriptions isolation test skipped because table is missing.');
    }
  }

  // Optional delete-account Edge Function verification
  const deleteProbe = await fetch(`${supabaseUrl}/functions/v1/delete-account`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirmation: 'NOPE' }),
  }).catch(() => null);
  if (!deleteProbe || deleteProbe.status === 404) {
    blocked += 1;
    console.log(
      'BLOCKED [INT]: Edge Function delete-account not deployed yet. Deploy via: supabase functions deploy delete-account'
    );
  } else if (deleteProbe.status === 401 || deleteProbe.status === 400) {
    passed += 1;
    console.log('PASS [INT]: delete-account rejects unauthenticated / unconfirmed requests');
  } else {
    failed += 1;
    console.error(`FAIL [INT]: delete-account returned unexpected HTTP ${deleteProbe.status} without auth`);
  }

  if (env.QA_DELETE_ACCOUNT_JWT && env.QA_ALLOW_DESTRUCTIVE_DELETE === '1') {
    await check('delete-account deletes a dedicated disposable QA user and cleans up auth/storage', async () => {
      const res = await fetch(`${supabaseUrl}/functions/v1/delete-account`, {
        method: 'POST',
        headers: {
          ...headers(env.QA_DELETE_ACCOUNT_JWT),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirmation: 'DELETE' }),
      });
      assert.equal(res.status, 200, `delete-account failed: ${res.status}`);
      const json = (await res.json()) as { deleted?: boolean };
      assert.equal(json.deleted, true, 'Expected deleted: true');
    });
  } else if (deleteProbe && (deleteProbe.status === 401 || deleteProbe.status === 400)) {
    blocked += 1;
    console.log('BLOCKED [INT]: Full account deletion test requires disposable QA_DELETE_ACCOUNT_JWT and QA_ALLOW_DESTRUCTIVE_DELETE=1.');
  }

  console.log(`\nLive Supabase Integration Summary: ${passed} PASS, ${blocked} BLOCKED, ${failed} FAIL.`);
  if (failed > 0) process.exit(1);
}

run();
