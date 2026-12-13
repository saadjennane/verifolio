import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { buildGoogleAuthUrl } from '@/lib/google/oauth';

// GET /api/calendar/auth/connect - OAuth URL for the Google connection (Calendar + Gmail)
export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
      return NextResponse.json({ error: 'Google OAuth non configuré' }, { status: 500 });
    }
    return NextResponse.json({ authUrl: buildGoogleAuthUrl(user.id) });
  } catch (error) {
    console.error('Error in GET /api/calendar/auth/connect:', error);
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}
