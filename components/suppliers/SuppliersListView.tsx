'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { InitialsAvatar, ListCard, StatusCell, TitleCell } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';

interface Supplier {
  id: string;
  nom: string;
  type: string;
  email: string | null;
  telephone: string | null;
  vat_enabled: boolean;
}

export function SuppliersListView() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const { openTab } = useTabsStore();

  useEffect(() => {
    loadSuppliers();
  }, []);

  async function loadSuppliers() {
    setLoading(true);
    try {
      const res = await fetch('/api/suppliers');
      if (res.ok) {
        const data = await res.json();
        setSuppliers(data.data || []);
      }
    } catch (error) {
      console.error('Error loading suppliers:', error);
    } finally {
      setLoading(false);
    }
  }

  const handleRowClick = (supplier: Supplier) => {
    openTab({
      type: 'supplier',
      path: `/suppliers/${supplier.id}`,
      title: supplier.nom,
      entityId: supplier.id,
    }, false);
  };

  const handleNewSupplier = () => {
    openTab({
      type: 'new-supplier',
      path: '/suppliers/new',
      title: 'Nouveau fournisseur',
    }, false);
  };

  const quickLinks = [
    {
      key: 'consultations',
      title: 'Consultations',
      description: 'Comparer les devis fournisseurs',
      iconClass: 'bg-[#8e4bd0]',
      path: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
      onClick: () => openTab({
        type: 'supplier-consultations',
        path: '/suppliers/consultations',
        title: 'Consultations',
      }, false),
    },
    {
      key: 'quotes',
      title: 'Devis reçus',
      description: 'Voir tous les devis fournisseurs',
      iconClass: 'bg-[#0067d6]',
      path: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
      onClick: () => openTab({
        type: 'supplier-quotes',
        path: '/suppliers/quotes',
        title: 'Devis fournisseurs',
      }, false),
    },
    {
      key: 'invoices',
      title: 'Factures reçues',
      description: 'Voir toutes les factures fournisseurs',
      iconClass: 'bg-[#d1304a]',
      path: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
      onClick: () => openTab({
        type: 'supplier-invoices',
        path: '/suppliers/invoices',
        title: 'Factures fournisseurs',
      }, false),
    },
  ];

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold text-foreground">Fournisseurs</h1>
            <p className="text-sm text-muted-foreground">Gérez vos fournisseurs et leurs informations</p>
          </div>
          <Button onClick={handleNewSupplier}>
            Nouveau fournisseur
          </Button>
        </div>

        {/* Content */}
        {loading ? (
          <div className="p-8 text-center text-muted-foreground">Chargement...</div>
        ) : suppliers.length === 0 ? (
          <ListCard className="flex flex-col items-center gap-4 p-8 text-center text-muted-foreground">
            <p>Aucun fournisseur</p>
            <Button onClick={handleNewSupplier}>Ajouter un fournisseur</Button>
          </ListCard>
        ) : (
          <ListCard>
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Nom</TableHead>
                  <TableHead className="w-28">Type</TableHead>
                  <TableHead className="w-[24%]">Email</TableHead>
                  <TableHead className="w-36">Téléphone</TableHead>
                  <TableHead className="w-24 text-center">TVA</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {suppliers.map((supplier) => (
                  <TableRow
                    key={supplier.id}
                    onClick={() => handleRowClick(supplier)}
                    className="cursor-pointer"
                  >
                    <TableCell>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <InitialsAvatar name={supplier.nom} />
                        <TitleCell title={supplier.nom} />
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {supplier.type === 'entreprise' ? 'Entreprise' : 'Particulier'}
                    </TableCell>
                    <TableCell className="truncate text-[13px] text-muted-foreground" title={supplier.email || undefined}>
                      {supplier.email || '—'}
                    </TableCell>
                    <TableCell className="text-[13px] tabular-nums text-muted-foreground">{supplier.telephone || '—'}</TableCell>
                    <StatusCell
                      tone={supplier.vat_enabled ? 'done' : 'draft'}
                      label={supplier.vat_enabled ? 'Oui' : 'Non'}
                      className="w-24"
                    />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ListCard>
        )}

        {/* Quick links */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {quickLinks.map((link) => (
            <button
              key={link.key}
              type="button"
              onClick={link.onClick}
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:bg-muted"
            >
              <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-lg text-white ${link.iconClass}`}>
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={link.path} />
                </svg>
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-medium text-foreground">{link.title}</span>
                <span className="text-sm text-muted-foreground">{link.description}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
