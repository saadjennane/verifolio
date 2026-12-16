'use client';

import { useParams } from 'next/navigation';
import { SupplierDetailView } from '@/components/suppliers/SupplierDetailView';

export default function SupplierDetailPage() {
  const params = useParams();
  return <SupplierDetailView supplierId={params.id as string} />;
}
