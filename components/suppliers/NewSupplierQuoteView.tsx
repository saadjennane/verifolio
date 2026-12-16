'use client';

import { useEffect, useState, useRef } from 'react';
import { Button } from '@/components/ui/Button';
import { ListCard } from '@/components/ui/list-kit';
import { useTabsStore } from '@/lib/stores/tabs-store';

interface Supplier {
  id: string;
  nom: string;
  vat_enabled: boolean;
}

interface Consultation {
  id: string;
  title: string;
}

interface OcrData {
  supplier_name?: string;
  reference?: string;
  date_devis?: string;
  date_validite?: string;
  total_ht?: number;
  total_tva?: number;
  total_ttc?: number;
  lines?: Array<{
    description: string;
    quantity: number;
    unit_price: number;
    total: number;
  }>;
}

export function NewSupplierQuoteView({ searchParams }: { searchParams: Pick<URLSearchParams, 'get'> }) {
  const supplierId = searchParams.get('supplier_id');
  const consultationId = searchParams.get('consultation_id');

  const { openTab, closeTab, activeTabId } = useTabsStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [documentUrl, setDocumentUrl] = useState<string | null>(null);
  const [ocrData, setOcrData] = useState<OcrData | null>(null);

  const [form, setForm] = useState({
    supplier_id: supplierId || '',
    consultation_id: consultationId || '',
    reference: '',
    date_devis: new Date().toISOString().split('T')[0],
    date_validite: '',
    total_ht: '',
    total_tva: '',
    total_ttc: '',
    vat_enabled: true,
    notes: '',
  });

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      // Load suppliers
      const suppliersRes = await fetch('/api/suppliers');
      if (suppliersRes.ok) {
        const data = await suppliersRes.json();
        setSuppliers(data.data || []);

        // Set VAT from pre-selected supplier
        if (supplierId) {
          const supplier = (data.data || []).find((s: Supplier) => s.id === supplierId);
          if (supplier) {
            setForm(prev => ({ ...prev, vat_enabled: supplier.vat_enabled }));
          }
        }
      }

      // Load consultations
      const consultationsRes = await fetch('/api/suppliers/consultations?status=open');
      if (consultationsRes.ok) {
        const data = await consultationsRes.json();
        setConsultations(data.data || []);
      }
    } catch (error) {
      console.error('Error loading data:', error);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('document_type', 'quote');
      formData.append('folder', 'supplier-quotes');

      const res = await fetch('/api/ocr/extract', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erreur OCR');
      }

      setDocumentUrl(data.document_url);
      setOcrData(data.data);

      // Pre-fill form with OCR data
      if (data.data) {
        const ocr = data.data;

        // Try to match supplier
        if (ocr.supplier_name) {
          const matchedSupplier = suppliers.find(
            s => s.nom.toLowerCase().includes(ocr.supplier_name.toLowerCase()) ||
                 ocr.supplier_name.toLowerCase().includes(s.nom.toLowerCase())
          );
          if (matchedSupplier) {
            setForm(prev => ({
              ...prev,
              supplier_id: matchedSupplier.id,
              vat_enabled: matchedSupplier.vat_enabled,
            }));
          }
        }

        setForm(prev => ({
          ...prev,
          reference: ocr.reference || prev.reference,
          date_devis: ocr.date_devis || prev.date_devis,
          date_validite: ocr.date_validite || prev.date_validite,
          total_ht: ocr.total_ht?.toString() || prev.total_ht,
          total_tva: ocr.total_tva?.toString() || prev.total_tva,
          total_ttc: ocr.total_ttc?.toString() || prev.total_ttc,
        }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du traitement');
    } finally {
      setUploading(false);
    }
  }

  function handleSupplierChange(supplierId: string) {
    const supplier = suppliers.find(s => s.id === supplierId);
    setForm(prev => ({
      ...prev,
      supplier_id: supplierId,
      vat_enabled: supplier?.vat_enabled ?? true,
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const payload = {
        supplier_id: form.supplier_id,
        consultation_id: form.consultation_id || null,
        reference: form.reference || null,
        date_devis: form.date_devis || null,
        date_validite: form.date_validite || null,
        total_ht: form.total_ht ? parseFloat(form.total_ht) : null,
        total_tva: form.total_tva ? parseFloat(form.total_tva) : null,
        total_ttc: form.total_ttc ? parseFloat(form.total_ttc) : null,
        vat_enabled: form.vat_enabled,
        notes: form.notes || null,
        document_url: documentUrl,
        ocr_data: ocrData,
      };

      const res = await fetch('/api/suppliers/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors de la création');
      }

      if (activeTabId) closeTab(activeTabId);
      openTab({
        type: 'supplier-quote',
        path: `/suppliers/quotes/${data.data.id}`,
        title: data.data.reference || 'Devis',
        entityId: data.data.id,
      }, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-8 px-8 py-8">
        <h1 className="text-2xl font-bold text-foreground">Nouveau devis fournisseur</h1>

        {/* OCR Upload */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="h-5 w-1 rounded-full bg-[#8e4bd0]" />
            <h2 className="text-[15px] font-semibold text-foreground">Scanner un document</h2>
          </div>
          <ListCard className="flex flex-col gap-4 p-5">
            <p className="text-sm text-muted-foreground">
              Uploadez une image ou un PDF du devis pour extraction automatique des informations.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf"
              onChange={handleFileUpload}
              className="hidden"
            />

            <div className="flex items-center gap-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
              >
                {uploading ? 'Analyse en cours...' : 'Uploader un document'}
              </Button>

              {documentUrl && (
                <a
                  href={documentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-foreground underline-offset-4 hover:text-primary hover:underline"
                >
                  Voir le document
                </a>
              )}
            </div>

            {ocrData && (
              <div className="flex items-center gap-3 rounded-lg border border-[#00c875]/40 bg-[#00c875]/10 p-3">
                <span aria-hidden="true" className="h-4 w-1 flex-none rounded-full bg-[#00c875]" />
                <p className="text-sm text-foreground">
                  Données extraites avec succès. Vérifiez et corrigez si nécessaire.
                </p>
              </div>
            )}
          </ListCard>
        </section>

        {/* Form */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-[15px] font-semibold text-foreground">Informations</h2>
          </div>
          <ListCard>
            <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-5">
              {error && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                  {error}
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-sm font-medium text-foreground">
                  Fournisseur *
                </label>
                <select
                  value={form.supplier_id}
                  onChange={(e) => handleSupplierChange(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  required
                >
                  <option value="">Sélectionner un fournisseur</option>
                  {suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.nom}
                    </option>
                  ))}
                </select>
                {ocrData?.supplier_name && !form.supplier_id && (
                  <p className="mt-1.5 text-sm text-[#b06506]">
                    Fournisseur détecté : {ocrData.supplier_name}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-foreground">
                  Consultation (optionnel)
                </label>
                <select
                  value={form.consultation_id}
                  onChange={(e) => setForm({ ...form, consultation_id: e.target.value })}
                  className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="">Aucune consultation</option>
                  {consultations.map((consultation) => (
                    <option key={consultation.id} value={consultation.id}>
                      {consultation.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-foreground">
                    Référence
                  </label>
                  <input
                    type="text"
                    value={form.reference}
                    onChange={(e) => setForm({ ...form, reference: e.target.value })}
                    className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    placeholder="DEV-2024-001"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-foreground">
                    Date du devis
                  </label>
                  <input
                    type="date"
                    value={form.date_devis}
                    onChange={(e) => setForm({ ...form, date_devis: e.target.value })}
                    className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-foreground">
                  Date de validité
                </label>
                <input
                  type="date"
                  value={form.date_validite}
                  onChange={(e) => setForm({ ...form, date_validite: e.target.value })}
                  className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="flex items-center gap-2 py-2">
                <input
                  type="checkbox"
                  id="vat_enabled"
                  checked={form.vat_enabled}
                  onChange={(e) => setForm({ ...form, vat_enabled: e.target.checked })}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                <label htmlFor="vat_enabled" className="text-sm text-foreground">
                  TVA appliquée
                </label>
              </div>

              {form.vat_enabled ? (
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-foreground">
                      Total HT
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.total_ht}
                      onChange={(e) => setForm({ ...form, total_ht: e.target.value })}
                      className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-foreground">
                      TVA
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.total_tva}
                      onChange={(e) => setForm({ ...form, total_tva: e.target.value })}
                      className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-foreground">
                      Total TTC
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.total_ttc}
                      onChange={(e) => setForm({ ...form, total_ttc: e.target.value })}
                      className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-foreground">
                    Montant total
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.total_ttc}
                    onChange={(e) => setForm({ ...form, total_ttc: e.target.value })}
                    className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-sm font-medium text-foreground">
                  Notes
                </label>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={3}
                  className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  placeholder="Remarques, conditions particulières..."
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={() => activeTabId && closeTab(activeTabId)}>
                  Annuler
                </Button>
                <Button type="submit" disabled={loading || !form.supplier_id}>
                  {loading ? 'Création...' : 'Créer le devis'}
                </Button>
              </div>
            </form>
          </ListCard>
        </section>
      </div>
    </div>
  );
}
