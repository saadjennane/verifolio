'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { PaymentModal } from './PaymentModal';
import type { PaymentCreate } from '@/lib/payments/types';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';

interface AdvanceButtonProps {
  clientId: string | null | undefined;
  missionId?: string;
  currency?: string;
  onSaved?: () => void;
}

/**
 * « + Avance » : enregistre un paiement reçu sans facture (payment_type 'advance'),
 * rattaché au client (et à la mission si fournie). Il pourra être associé
 * à une facture plus tard, comme depuis Trésorerie → Encaisser.
 */
export function AdvanceButton({ clientId, missionId, currency = DEFAULT_CURRENCY, onSaved }: AdvanceButtonProps) {
  const [open, setOpen] = useState(false);

  if (!clientId) return null;

  const handleSubmit = async (data: PaymentCreate) => {
    const res = await fetch('/api/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, client_id: clientId, mission_id: missionId ?? data.mission_id }),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      throw new Error(json?.error || "Erreur lors de l'enregistrement");
    }
    onSaved?.();
  };

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>+ Avance</Button>
      <PaymentModal
        isOpen={open}
        onClose={() => setOpen(false)}
        onSubmit={handleSubmit}
        clientId={clientId}
        missionId={missionId}
        defaultType="advance"
        currency={currency}
      />
    </>
  );
}
