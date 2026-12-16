'use client';

import { useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { useTheme } from 'next-themes';
import { ConfirmDialog } from './ConfirmDialog';
import { subscribeConfirm, type PendingConfirm } from '@/lib/ui/dialogs';

/** Monte la fenêtre de confirmation et les messages de l'app (voir lib/ui/dialogs). */
export function AppDialogsHost() {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => subscribeConfirm(setPending), []);

  return (
    <>
      <ConfirmDialog
        open={!!pending}
        onOpenChange={(open) => {
          if (!open) pending?.resolve(false);
        }}
        title={pending?.title ?? (pending?.danger ? 'Confirmer' : 'Confirmation')}
        description={pending?.message ?? ''}
        confirmLabel={pending?.confirmLabel ?? (pending?.danger ? 'Confirmer' : 'Oui')}
        cancelLabel={pending?.cancelLabel ?? 'Annuler'}
        variant={pending?.danger ? 'destructive' : 'default'}
        onConfirm={() => pending?.resolve(true)}
      />
      <Toaster
        position="bottom-right"
        richColors
        closeButton
        theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
        toastOptions={{ duration: 5000 }}
      />
    </>
  );
}
