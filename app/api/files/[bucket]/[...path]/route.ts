import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';
import { isOwnPath, isPrivateBucket } from '@/lib/storage/files';

/**
 * GET /api/files/<bucket>/<user_id>/...
 * Serves a private file to its owner through a 60-second signed URL.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ bucket: string; path: string[] }> }
) {
  const { bucket, path } = await params;
  if (!isPrivateBucket(bucket)) {
    return NextResponse.json({ error: 'Bucket inconnu' }, { status: 404 });
  }
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  }
  const objectPath = path.map(decodeURIComponent).join('/');
  if (!isOwnPath(objectPath, userId)) {
    return NextResponse.json({ error: 'Fichier introuvable' }, { status: 404 });
  }
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(objectPath, 60);
  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: 'Fichier introuvable' }, { status: 404 });
  }
  return NextResponse.redirect(data.signedUrl, 302);
}
