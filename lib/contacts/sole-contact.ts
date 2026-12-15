import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Business rule: while a client has a single contact, that contact handles
 * everything (operations, billing, sales, management) and is the main contact.
 * When a second contact is added, the first one keeps its roles until the user
 * splits them.
 */

export const ALL_ROLES = {
  handles_ops: true,
  handles_billing: true,
  handles_commercial: true,
  handles_management: true,
  is_primary: true,
} as const;

export interface ClientContactLink {
  id: string;
  handles_ops: boolean | null;
  handles_billing: boolean | null;
  handles_commercial: boolean | null;
  handles_management: boolean | null;
  is_primary: boolean | null;
  contact_deleted?: boolean;
}

/** The link to update when the client has a single (non-deleted) contact without every role. */
export function soleContactToComplete(links: ClientContactLink[]): string | null {
  const active = links.filter((l) => !l.contact_deleted);
  if (active.length !== 1) return null;
  const [link] = active;
  const complete = (Object.keys(ALL_ROLES) as (keyof typeof ALL_ROLES)[]).every((k) => link[k] === true);
  return complete ? null : link.id;
}

export const SECOND_CONTACT_NOTICE =
  'Ce client a maintenant 2 contacts : répartissez les rôles (opérations, facturation, direction, contact principal).';

/**
 * Applies the rule to one client after its contact links changed.
 * Returns the number of (non-deleted) contacts of the client, or null if it could not be read.
 * Never throws: the rule must not make the original write fail.
 */
export async function applySoleContactRule(supabase: SupabaseClient, clientId: string): Promise<number | null> {
  try {
    const { data, error } = await supabase
      .from('client_contacts')
      .select('id, handles_ops, handles_billing, handles_commercial, handles_management, is_primary, contacts(deleted_at)')
      .eq('client_id', clientId);
    if (error || !data) return null;

    const links: ClientContactLink[] = data.map((row) => {
      const contact = row.contacts as unknown as { deleted_at: string | null } | null;
      return { ...row, contact_deleted: !!contact?.deleted_at };
    });

    const toComplete = soleContactToComplete(links);
    if (toComplete) {
      await supabase.from('client_contacts').update(ALL_ROLES).eq('id', toComplete);
    }
    return links.filter((l) => !l.contact_deleted).length;
  } catch {
    return null;
  }
}

/** Applies the rule to every client of a contact, e.g. after the contact was deleted or restored. */
export async function applySoleContactRuleForContact(supabase: SupabaseClient, contactId: string): Promise<void> {
  try {
    const { data } = await supabase.from('client_contacts').select('client_id').eq('contact_id', contactId);
    for (const clientId of new Set((data ?? []).map((r) => r.client_id as string))) {
      await applySoleContactRule(supabase, clientId);
    }
  } catch {
    // The rule must not make the original write fail
  }
}
