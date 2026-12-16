'use client';

import { useState } from 'react';
import { TableCell } from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { STATUS_TONE_CLASSES, type StatusTone } from '@/lib/constants/statuses';
import { cn } from '@/lib/utils';

export interface StatusOption {
  value: string;
  label: string;
  tone: StatusTone;
}

/**
 * Cellule de statut d'une liste : un clic ouvre le menu de changement de statut
 * (sans ouvrir la fiche). Sans option possible, la cellule reste un simple libellé
 * et le clic ouvre la fiche comme le reste de la ligne.
 */
export function StatusMenuCell({
  tone,
  label,
  options,
  onSelect,
}: {
  tone: StatusTone;
  label: string;
  options: StatusOption[];
  onSelect: (value: string) => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  const cellClass = cn('w-32 p-0 text-center text-[13px] font-medium', STATUS_TONE_CLASSES[tone]);

  if (options.length === 0) {
    return <TableCell className={cn(cellClass, 'px-2')}>{label}</TableCell>;
  }

  return (
    <TableCell className={cellClass} onClick={(e) => e.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={busy}
            title="Changer le statut"
            className="h-full min-h-10 w-full px-2 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-foreground disabled:opacity-60"
          >
            {busy ? '…' : label}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="w-48 p-1">
          {options.map((opt) => (
            <DropdownMenuItem
              key={opt.value}
              onSelect={async () => {
                setBusy(true);
                try {
                  await onSelect(opt.value);
                } finally {
                  setBusy(false);
                }
              }}
              className={cn('my-0.5 justify-center rounded text-[13px] font-medium', STATUS_TONE_CLASSES[opt.tone])}
            >
              {opt.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </TableCell>
  );
}
