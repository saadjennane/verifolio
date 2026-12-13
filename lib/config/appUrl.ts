/** URL publique de l'application, sans « / » final. Configurée par NEXT_PUBLIC_APP_URL. */
export function appUrl(): string {
  const url =
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');
  return url.replace(/\/+$/, '');
}
