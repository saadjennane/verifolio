'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { NewSupplierQuoteView } from '@/components/suppliers/NewSupplierQuoteView';

function NewSupplierQuoteContent() {
  const searchParams = useSearchParams();
  return <NewSupplierQuoteView searchParams={searchParams} />;
}

export default function NewSupplierQuotePage() {
  return (
    <Suspense fallback={
      <div className="p-6 max-w-3xl">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-gray-200 rounded w-1/3"></div>
          <div className="h-64 bg-gray-200 rounded"></div>
        </div>
      </div>
    }>
      <NewSupplierQuoteContent />
    </Suspense>
  );
}
