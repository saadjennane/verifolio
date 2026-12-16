'use client';

import { useParams } from 'next/navigation';
import { ConsultationDetailView } from '@/components/suppliers/ConsultationDetailView';

export default function ConsultationDetailPage() {
  const params = useParams();
  return <ConsultationDetailView consultationId={params.id as string} />;
}
