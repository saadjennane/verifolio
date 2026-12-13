/**
 * Liste blanche des comptes autorisés à se connecter.
 *
 * ALLOWED_EMAILS : adresses séparées par des virgules (insensible à la casse).
 * Vide ou absente : tout compte authentifié est accepté (chaque utilisateur ne voit
 * de toute façon que ses propres données grâce au RLS). En production, renseignez-la.
 */
export function allowedEmails(): string[] {
  return (process.env.ALLOWED_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isEmailAllowed(email: string | null | undefined): boolean {
  const list = allowedEmails();
  if (list.length === 0) return true;
  return !!email && list.includes(email.trim().toLowerCase());
}
