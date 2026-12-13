import type { SupabaseClient } from '@supabase/supabase-js';

/** Private buckets: every object lives under "<user_id>/..." */
export const PRIVATE_BUCKETS = ['documents', 'verifolio-docs'] as const;
export type PrivateBucket = (typeof PRIVATE_BUCKETS)[number];

export function isPrivateBucket(bucket: string): bucket is PrivateBucket {
  return (PRIVATE_BUCKETS as readonly string[]).includes(bucket);
}

/** Stable app URL for a private file (stored in the database instead of a public URL) */
export function fileProxyUrl(bucket: PrivateBucket, path: string): string {
  return `/api/files/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

/** True when the object path belongs to the user ("<user_id>/...") */
export function isOwnPath(path: string, userId: string): boolean {
  return path.split('/')[0] === userId && !path.split('/').includes('..');
}

/**
 * Archives a generated PDF (invoice, quote, proposal) in the private
 * "documents" bucket: <user_id>/<kind>/<document_id>/<file name>.
 * Never throws: archiving must not block sending.
 */
export async function archivePdf(
  supabase: SupabaseClient,
  params: { userId: string; kind: 'invoices' | 'quotes' | 'proposals'; documentId: string; filename: string; pdf: Buffer }
): Promise<string | null> {
  const path = `${params.userId}/${params.kind}/${params.documentId}/${Date.now()}-${params.filename}`;
  try {
    const { error } = await supabase.storage
      .from('documents')
      .upload(path, params.pdf, { contentType: 'application/pdf', upsert: false });
    if (error) throw new Error(error.message);
    return path;
  } catch (error) {
    console.error('[Storage] PDF archive failed:', error instanceof Error ? error.message : error);
    return null;
  }
}
