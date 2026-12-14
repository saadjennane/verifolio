import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isEmailAllowed } from '@/lib/auth/allowed';

export async function middleware(request: NextRequest) {
  // Routes publiques (accessibles sans authentification)
  const publicRoutes = [
    '/login',
    '/auth/callback',
    '/p/',      // Propositions publiques
    '/b/',      // Briefs publics
    '/q/',      // Devis publics
    '/i/',      // Factures publiques
    '/r/',      // Review requests publics
    '/api/public/', // APIs publiques
    '/api/cron/',   // Tâches planifiées : protégées par CRON_SECRET dans la route
  ];
  const isPublicRoute = publicRoutes.some(path =>
    request.nextUrl.pathname.startsWith(path)
  );

  // Pour les routes publiques, pas besoin de vérifier l'auth
  if (isPublicRoute) {
    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // getClaims verifies the session JWT locally (signature check against the
  // project's public keys, cached), instead of a network call to Supabase Auth
  // on every request. Route handlers still call getUser() for their own checks.
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  const user = claims?.sub ? { id: claims.sub, email: (claims.email as string | undefined) ?? null } : null;

  // Rediriger vers /login si non authentifié
  if (!user) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }

  // Compte hors liste blanche (ALLOWED_EMAILS) : déconnexion puis retour au login
  if (!isEmailAllowed(user.email)) {
    await supabase.auth.signOut();
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '?error=not_allowed';
    const redirect = NextResponse.redirect(url);
    supabaseResponse.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  // Rediriger les utilisateurs connectés depuis login vers la page d'accueil
  if (request.nextUrl.pathname === '/login') {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
