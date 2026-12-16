'use client';

import { useParams } from 'next/navigation';
import { ExpenseDetailView } from '@/components/expenses/ExpenseDetailView';

export default function ExpenseDetailPage() {
  const params = useParams();
  return <ExpenseDetailView expenseId={params.id as string} />;
}
