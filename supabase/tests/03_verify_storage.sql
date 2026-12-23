-- Bill Box — Read-Only Private Storage Verification
-- Confirms receipts & avatars buckets are private (public = false), enforce MIME/size limits,
-- have 8 owner-scoped policies, and have NO broad anon/public policies.

-- 1. Bucket configuration (expect receipts=26214400, avatars=5242880, both public=false)
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id in ('receipts', 'avatars')
order by id;

-- 2. Expected owner-scoped policies on storage.objects (expect 8 rows)
select policyname, permissive, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
  and (policyname like 'receipts_%' or policyname like 'avatars_%')
order by policyname;

-- 3. Any unexpected broad policy on storage.objects affecting receipts/avatars (expect 0 rows)
select policyname, permissive, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
  and permissive = 'PERMISSIVE'
  and (
    coalesce(qual, '') ilike '%receipts%'
    or coalesce(qual, '') ilike '%avatars%'
    or coalesce(with_check, '') ilike '%receipts%'
    or coalesce(with_check, '') ilike '%avatars%'
  )
  and (
    'anon' = any(roles)
    or 'public' = any(roles)
    or (
      coalesce(qual, '') not ilike '%storage.foldername(name)%'
      and coalesce(with_check, '') not ilike '%storage.foldername(name)%'
    )
  )
order by policyname;
