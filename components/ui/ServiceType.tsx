'use client';

import { cn } from '@/lib/utils';
import {
  SERVICE_TYPES,
  SERVICE_TYPE_CONFIG,
  isServiceType,
  type ServiceType,
} from '@/lib/constants/service-types';

/**
 * Pastille de type de prestation (Conseil / Mentalisme).
 * N'affiche rien si le type n'est pas renseigné.
 */
export function ServiceTypeBadge({
  value,
  className,
}: {
  value: string | null | undefined;
  className?: string;
}) {
  if (!isServiceType(value)) return null;
  const config = SERVICE_TYPE_CONFIG[value];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium',
        config.className,
        className
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', config.dotClassName)} />
      {config.label}
    </span>
  );
}

/**
 * Sélecteur segmenté du type de prestation.
 * Un second clic sur l'option active la désélectionne (type non renseigné).
 */
export function ServiceTypePicker({
  value,
  onChange,
  label = 'Type de prestation',
  className,
}: {
  value: ServiceType | null;
  onChange: (value: ServiceType | null) => void;
  label?: string;
  className?: string;
}) {
  return (
    <div className={className}>
      {label && <span className="block text-sm font-medium text-gray-700 mb-2">{label}</span>}
      <div role="radiogroup" aria-label={label} className="inline-flex gap-2">
        {SERVICE_TYPES.map((type) => {
          const config = SERVICE_TYPE_CONFIG[type];
          const active = value === type;
          return (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(active ? null : type)}
              className={cn(
                'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
                active
                  ? cn(config.className, 'border-transparent')
                  : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-50'
              )}
            >
              <span className={cn('h-2 w-2 rounded-full', config.dotClassName)} />
              {config.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
