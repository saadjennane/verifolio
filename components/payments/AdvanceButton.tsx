'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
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
 * rattaché au client et à une mission (obligatoire : imposée ou choisie). Il pourra être associé
 * à une facture plus tard, comme depuis Trésorerie → Encaisser.
 */
export function AdvanceButton({ clientId, missionId, currency = DEFAULT_CURRENCY, onSaved }: AdvanceButtonProps) {
  const [open, setOpen] = useState(false);
  const [missionOptions, setMissionOptions] = useState<{ id: string; title: string }[] | undefined>(undefined);

  if (!clientId) return null;

  // Depuis la fiche client : proposer les missions ouvertes du client (une avance exige une mission)
  const openModal = async () => {
    if (!missionId) {
      const { data } = await createClient()
        .from('missions')
        .select('id, title')
        .eq('client_id', clientId)
        .is('deleted_at', null)
        .not('status', 'in', '(closed,cancelled)')
        .order('created_at', { ascending: false });
      setMissionOptions(data ?? []);
    }
    setOpen(true);
  };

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
      <Button variant="secondary" onClick={openModal}>+ Avance</Button>
      <PaymentModal
        isOpen={open}
        onClose={() => setOpen(false)}
        onSubmit={handleSubmit}
        clientId={clientId}
        missionId={missionId}
        missionOptions={missionId ? undefined : missionOptions}
        defaultType="advance"
        currency={currency}
      />
    </>
  );
}
