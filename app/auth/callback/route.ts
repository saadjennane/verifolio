import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { isEmailAllowed } from '@/lib/auth/allowed';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(request: NextRequest) {
  const startTime = Date.now();
  console.log('[auth/callback] Start');
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const origin = requestUrl.origin;

  console.log('[auth/callback] code:', code ? 'present' : 'missing', 'origin:', origin);
  let exchangeError: string | null = null;

  if (code) {
    const cookieStore = await cookies();
    console.log('[auth/callback] Cookies obtained:', Date.now() - startTime, 'ms');

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll(cookiesToSet) {
            try {
              cookiesToSet.forEach(({ name, value, options }) =>
                cookieStore.set(name, value, options)
              );
            } catch {
              // Server Component context - ignore
            }
          },
        },
      }
    );
    console.log('[auth/callback] Supabase client created:', Date.now() - startTime, 'ms');

    const exchangeStart = Date.now();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    console.log('[auth/callback] exchangeCodeForSession:', Date.now() - exchangeStart, 'ms', error ? `error: ${error.message}` : 'success');
    if (error) exchangeError = error.message;

    if (!error && data.user) {
      console.log('[auth/callback] User authenticated:', data.user.id.substring(0, 8));

      if (!isEmailAllowed(data.user.email)) {
        console.warn('[auth/callback] Compte non autorisé, déconnexion');
        await supabase.auth.signOut();
        return NextResponse.redirect(`${origin}/login?error=not_allowed`);
      }

      // Vérifier si l'utilisateur a déjà une company
      const companyStart = Date.now();
      const { data: existingCompany } = await supabase
        .from('companies')
        .select('id')
        .eq('user_id', data.user.id)
        .single();
      console.log('[auth/callback] Company check:', Date.now() - companyStart, 'ms', existingCompany ? 'exists' : 'not found');

      // Créer une company pour les nouveaux utilisateurs OAuth
      if (!existingCompany) {
        const userName =
          data.user.user_metadata?.full_name ||
          data.user.user_metadata?.name ||
          data.user.email?.split('@')[0] ||
          'Mon entreprise';

        const insertStart = Date.now();
        const { error: companyError } = await supabase.from('companies').insert({
          user_id: data.user.id,
          display_name: userName,
        });
        if (companyError) console.error('[auth/callback] Company creation failed:', companyError.message);
        console.log('[auth/callback] Company created:', Date.now() - insertStart, 'ms');
      }

      console.log('[auth/callback] Total time:', Date.now() - startTime, 'ms - redirecting to /');
      return NextResponse.redirect(`${origin}/`);
    }
  }

  // Erreur OAuth : renvoyer le motif (Supabase le passe en paramètre quand il refuse)
  const reason =
    requestUrl.searchParams.get('error_description') ||
    requestUrl.searchParams.get('error') ||
    exchangeError ||
    (code ? 'échange du code refusé' : 'aucun code reçu');
  console.error('[auth/callback] Échec :', reason, '| origin:', origin);
  const target = new URL('/login', origin);
  target.searchParams.set('error', 'oauth_error');
  target.searchParams.set('reason', reason.slice(0, 200));
  return NextResponse.redirect(target);
}
