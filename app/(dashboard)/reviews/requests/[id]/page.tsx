'use client';

import { use } from 'react';
import { ReviewRequestDetailView } from '@/components/reviews/ReviewRequestDetailView';

export default function ReviewRequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <ReviewRequestDetailView id={id} />;
}
