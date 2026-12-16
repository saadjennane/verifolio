'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { CreateModal } from '@/components/modals/CreateModal';

export function CreateButton() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
      >
        <Plus className="h-4 w-4" />
        <span>Nouveau</span>
      </button>
      <CreateModal isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </>
  );
}
