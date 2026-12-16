'use client';

import { useParams } from 'next/navigation';
import { SupplierQuoteDetailView } from '@/components/suppliers/SupplierQuoteDetailView';

export default function SupplierQuoteDetailPage() {
  const params = useParams();
  return <SupplierQuoteDetailView quoteId={params.id as string} />;
}
