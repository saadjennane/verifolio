/**
 * Contexte figé de l'application : SARL au Maroc.
 * Source unique pour la devise, la TVA et les formats par défaut.
 */

export const COUNTRY_CODE = 'MA' as const;
export const DEFAULT_CURRENCY: string = 'MAD';
export const DEFAULT_TAX_RATE = 20;
export const DEFAULT_LOCALE = 'fr-MA' as const;

/**
 * Devises proposées sur un document (clients étrangers).
 * MAD reste la devise par défaut et la devise de pilotage.
 */
export const DOCUMENT_CURRENCY_OPTIONS = [
  { value: 'MAD', label: 'MAD (DH)', symbol: 'DH' },
  { value: 'EUR', label: 'EUR (€)', symbol: '€' },
  { value: 'USD', label: 'USD ($)', symbol: '$' },
] as const;

/** Champs légaux marocains attendus sur les documents (créés par la migration 101). */
export const MOROCCO_LEGAL_FIELDS = [
  { key: 'ice', label: 'ICE' },
  { key: 'if', label: 'IF' },
  { key: 'rc', label: 'RC' },
  { key: 'patente', label: 'Patente' },
  { key: 'cnss', label: 'CNSS' },
  { key: 'capital', label: 'Capital social' },
] as const;
