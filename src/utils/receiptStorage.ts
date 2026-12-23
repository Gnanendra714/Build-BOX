import { AVATARS_BUCKET, RECEIPTS_BUCKET, supabase } from '../integrations/supabase/client';
import { FIELD_LIMITS } from '../types/billbox';

const IDB_NAME = 'billbox-receipt-cache-db';
const IDB_STORE = 'receipts';
const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
const ACCEPTED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const viteEnv = (import.meta as { env?: Record<string, string | undefined> }).env || {};
const configuredMaxMb = Number(viteEnv.VITE_MAX_RECEIPT_MB || 25);
export const MAX_RECEIPT_BYTES =
  Number.isFinite(configuredMaxMb) && configuredMaxMb > 0 && configuredMaxMb <= 25
    ? Math.round(configuredMaxMb * 1024 * 1024)
    : FIELD_LIMITS.MAX_RECEIPT_BYTES;

export interface UploadedReceiptMeta {
  receiptUrl: string;
  receiptStoragePath: string;
  receiptFileName: string;
  receiptMimeType: string;
  receiptSizeBytes: number;
  receiptLocalId: string;
  storageMode: 'cloud' | 'local';
}

function openReceiptDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveBlobLocally(localId: string, file: Blob): Promise<void> {
  try {
    const db = await openReceiptDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(file, localId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Offline preview cache is optional
  }
}

export async function getLocalReceiptBlob(localId: string): Promise<Blob | null> {
  if (!localId) return null;
  try {
    const db = await openReceiptDb();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(localId);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteLocalReceiptBlob(localId: string): Promise<void> {
  if (!localId) return;
  try {
    const db = await openReceiptDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(localId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore local cache cleanup errors
  }
}

export function normalizeReceiptMimeType(rawMime: string, fileName: string = ''): string {
  const lower = (rawMime || '').trim().toLowerCase();
  if (lower === 'image/jpg' || lower === 'image/pjpeg') return 'image/jpeg';
  if (ACCEPTED_MIME_TYPES.includes(lower)) return lower;
  if (!lower) {
    const ext = fileName.split('.').pop()?.toLowerCase() || '';
    if (ext === 'pdf') return 'application/pdf';
    if (ext === 'png') return 'image/png';
    if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  }
  return lower;
}

export function validateReceiptFile(file: File): string | null {
  const normalizedMime = normalizeReceiptMimeType(file.type, file.name);
  if (!ACCEPTED_MIME_TYPES.includes(normalizedMime)) {
    return 'Only JPG, JPEG, PNG, or PDF files are supported.';
  }
  if (file.size <= 0) {
    return 'Selected receipt file is empty.';
  }
  if (file.size > MAX_RECEIPT_BYTES) {
    return `Receipt file size must be ${Math.round(MAX_RECEIPT_BYTES / (1024 * 1024))} MB or smaller.`;
  }
  return null;
}

/**
 * Generates a short-lived signed URL for a private receipt object stored under {userId}/...
 * Never uses public bucket URLs.
 */
export async function getSignedReceiptUrl(
  storagePath: string,
  expiresInSeconds = 3600
): Promise<string> {
  if (!storagePath || !supabase) return '';
  const { data, error } = await supabase.storage
    .from(RECEIPTS_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);
  if (error) throw new Error(`Receipt URL could not be refreshed: ${error.message}`);
  if (!data?.signedUrl) throw new Error('Receipt URL could not be refreshed.');
  return data.signedUrl;
}

/**
 * Generates a short-lived signed URL for a private profile avatar stored under {userId}/...
 */
export async function getSignedAvatarUrl(
  storagePath: string,
  expiresInSeconds = 3600
): Promise<string> {
  if (!storagePath || !supabase) return '';
  const { data, error } = await supabase.storage
    .from(AVATARS_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);
  if (error) throw new Error(`Profile photo URL could not be refreshed: ${error.message}`);
  if (!data?.signedUrl) throw new Error('Profile photo URL could not be refreshed.');
  return data.signedUrl;
}

export async function uploadReceiptAsset(
  file: File,
  userId: string,
  productId: string,
  onProgress?: (percent: number) => void
): Promise<UploadedReceiptMeta> {
  const validationError = validateReceiptFile(file);
  if (validationError) {
    throw new Error(validationError);
  }
  if (!supabase) {
    throw new Error('Supabase is not configured. Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to upload receipts.');
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180);
  const localId = `rcpt_${productId}_${Date.now()}`;
  const mimeType = normalizeReceiptMimeType(file.type, safeName);
  // Path MUST start with userId/ to satisfy private Storage RLS policies
  const storagePath = `${userId}/${productId}/${Date.now()}_${safeName}`;

  onProgress?.(10);
  await saveBlobLocally(localId, file);
  onProgress?.(30);

  let uploadError: Error | null = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const { error } = await supabase.storage
      .from(RECEIPTS_BUCKET)
      .upload(storagePath, file, {
        contentType: mimeType,
        upsert: false,
      });
    if (!error) {
      uploadError = null;
      break;
    }
    uploadError = new Error(error.message);
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  if (uploadError) {
    const { error: cleanupErr } = await supabase.storage
      .from(RECEIPTS_BUCKET)
      .remove([storagePath]);
    await deleteLocalReceiptBlob(localId);
    if (cleanupErr) {
      throw new Error(
        `Private receipt upload failed: ${uploadError.message}; cleanup failed: ${cleanupErr.message}`,
      );
    }
    throw new Error(`Private receipt upload failed: ${uploadError.message}`);
  }

  onProgress?.(85);
  let signedUrl: string;
  try {
    signedUrl = await getSignedReceiptUrl(storagePath);
  } catch (error) {
    const { error: cleanupErr } = await supabase.storage
      .from(RECEIPTS_BUCKET)
      .remove([storagePath]);
    await deleteLocalReceiptBlob(localId);
    if (cleanupErr) {
      throw new Error(
        `${error instanceof Error ? error.message : String(error)}; uploaded receipt cleanup failed: ${cleanupErr.message}`,
      );
    }
    throw error;
  }
  onProgress?.(100);

  return {
    receiptUrl: signedUrl.slice(0, 2000),
    receiptStoragePath: storagePath.slice(0, 500),
    receiptFileName: safeName,
    receiptMimeType: mimeType.slice(0, 100),
    receiptSizeBytes: file.size,
    receiptLocalId: localId,
    storageMode: 'cloud',
  };
}

export async function uploadProfileAvatar(
  file: File,
  userId: string
): Promise<{ storagePath: string; signedUrl: string }> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const mime = (file.type || '').toLowerCase();
  const normalized = mime === 'image/jpg' ? 'image/jpeg' : mime;
  if (!ACCEPTED_AVATAR_TYPES.includes(normalized)) {
    throw new Error('Profile photo must be a JPG, PNG, or WebP image.');
  }
  if (file.size <= 0 || file.size > FIELD_LIMITS.MAX_AVATAR_BYTES) {
    throw new Error('Profile photo must be 5 MB or smaller.');
  }

  const ext = normalized === 'image/png' ? 'png' : normalized === 'image/webp' ? 'webp' : 'jpg';
  const storagePath = `${userId}/avatar_${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(AVATARS_BUCKET).upload(storagePath, file, {
    contentType: normalized,
    upsert: true,
  });
  if (error) {
    const { error: cleanupErr } = await supabase.storage
      .from(AVATARS_BUCKET)
      .remove([storagePath]);
    if (cleanupErr) {
      throw new Error(
        `Avatar upload failed: ${error.message}; cleanup failed: ${cleanupErr.message}`,
      );
    }
    throw new Error(`Avatar upload failed: ${error.message}`);
  }
  let avatarUrl: string;
  try {
    avatarUrl = await getSignedAvatarUrl(storagePath);
  } catch (err) {
    const { error: cleanupErr } = await supabase.storage
      .from(AVATARS_BUCKET)
      .remove([storagePath]);
    if (cleanupErr) {
      throw new Error(
        `${err instanceof Error ? err.message : String(err)}; uploaded profile photo cleanup failed: ${cleanupErr.message}`,
      );
    }
    throw err;
  }
  return { storagePath, signedUrl: avatarUrl };
}

export async function removeProfileAvatarAsset(storagePath: string): Promise<void> {
  if (!storagePath || !supabase) return;
  const { error } = await supabase.storage
    .from(AVATARS_BUCKET)
    .remove([storagePath]);
  if (error) throw new Error(`Profile photo cleanup failed: ${error.message}`);
}

export function isMissingReceiptObjectError(error: {
  statusCode?: string | number;
  message: string;
}): boolean {
  return Number(error.statusCode) === 404 && /object.*not found/i.test(error.message);
}

export async function removeReceiptAsset(storagePath: string, localId: string): Promise<void> {
  if (!storagePath && !localId) return;
  await deleteLocalReceiptBlob(localId);
  if (!storagePath) return;
  if (!supabase) {
    throw new Error('Supabase is not configured; receipt storage cleanup was skipped.');
  }
  const { error } = await supabase.storage.from(RECEIPTS_BUCKET).remove([storagePath]);
  if (error) {
    if (!isMissingReceiptObjectError(error)) {
      throw new Error(`Receipt cleanup failed: ${error.message}`);
    }
  }
}
