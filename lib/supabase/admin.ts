// Client Supabase « service role » : contourne le RLS.
// Réservé au serveur (tâches planifiées, sauvegardes). Ne jamais l'importer côté client.
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';

export function createAdminClient(): SupabaseClient {
  if (typeof window !== 'undefined') {
    throw new Error('Le client service role ne doit jamais être utilisé dans le navigateur');
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY ou NEXT_PUBLIC_SUPABASE_URL manquant');
  }
  return createSupabaseClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
