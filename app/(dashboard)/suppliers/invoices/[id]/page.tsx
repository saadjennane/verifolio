'use client';

import { useParams } from 'next/navigation';
import { SupplierInvoiceDetailView } from '@/components/suppliers/SupplierInvoiceDetailView';

export default function SupplierInvoiceDetailPage() {
  const params = useParams();
  return <SupplierInvoiceDetailView invoiceId={params.id as string} />;
}
