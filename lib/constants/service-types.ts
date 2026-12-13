/**
 * Les deux casquettes facturées par la SARL.
 * Portées par deals, propositions, devis, factures et missions (colonne service_type).
 * L'héritage deal -> documents est géré en base (migration 101).
 */

export const SERVICE_TYPES = ['conseil', 'mentalisme'] as const;

export type ServiceType = (typeof SERVICE_TYPES)[number];

export const SERVICE_TYPE_CONFIG: Record<
  ServiceType,
  { label: string; shortLabel: string; className: string; dotClassName: string }
> = {
  conseil: {
    label: 'Conseil',
    shortLabel: 'Conseil',
    className: 'bg-blue-100 text-blue-700',
    dotClassName: 'bg-blue-500',
  },
  mentalisme: {
    label: 'Mentalisme',
    shortLabel: 'Mentalisme',
    className: 'bg-purple-100 text-purple-700',
    dotClassName: 'bg-purple-500',
  },
};

export const SERVICE_TYPE_OPTIONS = SERVICE_TYPES.map((value) => ({
  value,
  label: SERVICE_TYPE_CONFIG[value].label,
}));

export function isServiceType(value: unknown): value is ServiceType {
  return typeof value === 'string' && (SERVICE_TYPES as readonly string[]).includes(value);
}
