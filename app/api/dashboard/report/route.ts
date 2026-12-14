import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';
import { DEFAULT_CURRENCY } from '@/lib/constants/locale';
import { remainingOnInvoice } from '@/lib/invoices/collected';
import { daysOverdue, effectiveDueDate, getOverdueDelayDays } from '@/lib/invoices/overdue';

interface OverdueInvoice {
  id: string;
  number: string;
  clientName: string;
  amount: number;
  dueDate: string;
  daysOverdue: number;
}

interface PendingDeal {
  id: string;
  title: string;
  clientName: string;
  stage: string;
  lastActivityDate: string | null;
}

interface Action {
  id: string;
  type: 'relance' | 'suivi' | 'action';
  label: string;
  entityType: 'invoice' | 'quote' | 'deal';
  entityId: string;
}

interface DashboardReport {
  revenue: number;
  unpaid: number;
  overdueCount: number;
  overdueInvoices: OverdueInvoice[];
  pendingDeals: PendingDeal[];
  actions: Action[];
  currency: string;
}

/**
 * GET /api/dashboard/report
 * Returns daily report data for dashboard
 */
export async function GET() {
  try {
    const supabase = await createClient();
    const userId = await getUserId(supabase);

    if (!userId) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }

    const today = new Date();
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1)
      .toISOString()
      .split('T')[0];

    // Fetch all data in parallel
    const [revenueRes, sentInvoicesRes, pendingQuotesRes, pendingDealsRes, currencyRes] = await Promise.all([
      // Revenue: money actually received from clients this month
      supabase
        .from('payments')
        .select('amount, payment_type, payment_status')
        .eq('user_id', userId)
        .in('payment_type', ['payment', 'advance', 'refund'])
        .gte('payment_date', startOfMonth),

      // Sent invoices with their payments: unpaid and overdue are computed from them
      supabase
        .from('invoices')
        .select('id, numero, status, total_ttc, amount_due, date_emission, date_echeance, clients(nom), payments(amount, payment_type, payment_status)')
        .eq('user_id', userId)
        .eq('status', 'envoyee')
        .is('deleted_at', null),

      // Pending quotes: sent, oldest first
      supabase
        .from('quotes')
        .select('id, numero, total_ttc, date_emission, clients(nom)')
        .eq('user_id', userId)
        .eq('status', 'envoye')
        .is('deleted_at', null)
        .order('date_emission', { ascending: true })
        .limit(3),

      // Open deals: new, in preparation or proposal sent, least recently touched first
      supabase
        .from('deals')
        .select('id, title, status, updated_at, clients(nom)')
        .eq('user_id', userId)
        .in('status', ['new', 'draft', 'sent'])
        .is('deleted_at', null)
        .order('updated_at', { ascending: true })
        .limit(3),

      // Currency from company settings
      supabase
        .from('companies')
        .select('default_currency')
        .eq('user_id', userId)
        .maybeSingle(),
    ]);

    const revenue = (revenueRes.data || []).reduce((sum, p) => {
      if (p.payment_status && p.payment_status !== 'completed') return sum;
      const amount = Math.abs(Number(p.amount) || 0);
      return sum + (p.payment_type === 'refund' ? -amount : amount);
    }, 0);

    // Remaining and lateness per sent invoice (due date, else 60 days after issue)
    type PaymentRow = { amount: number; payment_type: string; payment_status: string | null };
    type SentInvoiceRow = {
      id: string;
      numero: string;
      status: string;
      total_ttc: number;
      amount_due: number | null;
      date_emission: string;
      date_echeance: string | null;
      clients: { nom?: string } | null;
      payments: PaymentRow[] | null;
    };
    const overdueDays = await getOverdueDelayDays(supabase);
    const sentInvoices = ((sentInvoicesRes.data || []) as unknown as SentInvoiceRow[]).map((inv) => {
      const collected = (inv.payments || []).reduce((sum: number, p: PaymentRow) => {
        if (p.payment_status && p.payment_status !== 'completed') return sum;
        const amount = Math.abs(Number(p.amount) || 0);
        return sum + (p.payment_type === 'refund' ? -amount : p.payment_type === 'payment' || p.payment_type === 'advance' ? amount : 0);
      }, 0);
      const remaining = remainingOnInvoice(inv, collected);
      return { inv, remaining, late: daysOverdue(inv, remaining, today, overdueDays) };
    });
    const unpaid = sentInvoices.reduce((sum, x) => sum + x.remaining, 0);

    const overdueAll = sentInvoices.filter((x) => x.late > 0).sort((a, b) => b.late - a.late);
    const overdueInvoices: OverdueInvoice[] = overdueAll.slice(0, 5).map(({ inv, remaining, late }) => ({
      id: inv.id,
      number: inv.numero,
      clientName: inv.clients?.nom || 'Client inconnu',
      amount: remaining,
      dueDate: (effectiveDueDate(inv, overdueDays)?.toISOString() || '').slice(0, 10),
      daysOverdue: late,
    }));

    const dealLabels: Record<string, string> = { new: 'Nouveau', draft: 'En préparation', sent: 'Proposition envoyée' };
    type DealRow = { id: string; title: string; status: string; updated_at: string | null; clients: { nom?: string } | null };
    const pendingDeals: PendingDeal[] = ((pendingDealsRes.data || []) as unknown as DealRow[]).map((deal) => ({
      id: deal.id,
      title: deal.title,
      clientName: deal.clients?.nom || 'Client inconnu',
      stage: dealLabels[deal.status] || deal.status,
      lastActivityDate: deal.updated_at,
    }));

    // Generate actions based on data
    const actions: Action[] = [];

    // Add invoice reminders (overdue > 7 days)
    for (const inv of overdueInvoices) {
      if (inv.daysOverdue >= 7 && actions.length < 3) {
        actions.push({
          id: `relance-${inv.id}`,
          type: 'relance',
          label: `Relancer ${inv.clientName} pour facture ${inv.number}`,
          entityType: 'invoice',
          entityId: inv.id,
        });
      }
    }

    // Add quote follow-ups (sent > 5 days)
    const fiveDaysAgo = new Date(today.getTime() - 5 * 24 * 60 * 60 * 1000);
    for (const quote of pendingQuotesRes.data || []) {
      if (actions.length >= 3) break;
      const sentDate = new Date(quote.date_emission);
      if (sentDate < fiveDaysAgo) {
        actions.push({
          id: `suivi-quote-${quote.id}`,
          type: 'suivi',
          label: `Suivre devis ${quote.numero} avec ${(quote as unknown as { clients: { nom?: string } | null }).clients?.nom || 'client'}`,
          entityType: 'quote',
          entityId: quote.id,
        });
      }
    }

    // Add deal follow-ups (no activity > 10 days)
    const tenDaysAgo = new Date(today.getTime() - 10 * 24 * 60 * 60 * 1000);
    for (const deal of pendingDeals) {
      if (actions.length >= 3) break;
      if (deal.lastActivityDate) {
        const lastActivity = new Date(deal.lastActivityDate);
        if (lastActivity < tenDaysAgo) {
          actions.push({
            id: `suivi-deal-${deal.id}`,
            type: 'suivi',
            label: `Relancer deal "${deal.title}"`,
            entityType: 'deal',
            entityId: deal.id,
          });
        }
      }
    }

    const report: DashboardReport = {
      revenue,
      unpaid,
      overdueCount: overdueAll.length,
      overdueInvoices: overdueInvoices.slice(0, 3),
      pendingDeals,
      actions,
      currency: currencyRes.data?.default_currency || DEFAULT_CURRENCY,
    };

    return NextResponse.json({ success: true, data: report });
  } catch (error) {
    console.error('GET /api/dashboard/report error:', error);
    return NextResponse.json(
      { error: 'Erreur lors de la récupération du rapport' },
      { status: 500 }
    );
  }
}
