import { useCompany } from '@/lib/hooks/useCompanyData';
import { normalizeDelayDays } from '@/lib/invoices/overdue';

/** Days after issue before a sent invoice without due date is late (Settings, 60 by default) */
export function useOverdueDelayDays(): number {
  const { data: company } = useCompany();
  return normalizeDelayDays(company?.overdue_after_days);
}
