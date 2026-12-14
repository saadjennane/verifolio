import { NextResponse } from 'next/server';
import { recordRemainingPayment } from '@/lib/invoices/collected';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';

/**
 * DELETE /api/invoices/bulk
 * Soft delete multiple invoices
 * Body: { ids: string[] }
 */
export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();
    const userId = await getUserId(supabase);

    if (!userId) {
      return NextResponse.json({ error: 'Non authentifie' }, { status: 401 });
    }

    const body = await request.json();
    const { ids } = body;

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json(
        { error: 'ids requis (tableau non vide)' },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from('invoices')
      .update({ deleted_at: new Date().toISOString() })
      .eq('user_id', userId)
      .in('id', ids)
      .is('deleted_at', null)
      .select('id');

    if (error) {
      console.error('Bulk delete invoices error:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      deleted: data?.length || 0,
    });
  } catch (error) {
    console.error('DELETE /api/invoices/bulk error:', error);
    return NextResponse.json(
      { error: 'Erreur lors de la suppression' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/invoices/bulk
 * Update status for multiple invoices
 * Body: { ids: string[], updates: { status: 'brouillon' | 'envoyee' | 'payee' | 'annulee' } }
 * Marking a sent invoice as paid also records the remaining amount as a payment.
 */
export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();
    const userId = await getUserId(supabase);

    if (!userId) {
      return NextResponse.json({ error: 'Non authentifie' }, { status: 401 });
    }

    const body = await request.json();
    const { ids, updates } = body;

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json(
        { error: 'ids requis (tableau non vide)' },
        { status: 400 }
      );
    }

    if (!updates?.status) {
      return NextResponse.json(
        { error: 'status requis dans updates' },
        { status: 400 }
      );
    }

    // 'partielle' and 'en_retard' are computed from payments and dates, never stored
    const validStatuses = ['brouillon', 'envoyee', 'payee', 'annulee'];
    if (!validStatuses.includes(updates.status)) {
      return NextResponse.json(
        { error: `status invalide (${validStatuses.join(', ')})` },
        { status: 400 }
      );
    }

    if (updates.status === 'payee') {
      const { data: toSettle } = await supabase
        .from('invoices')
        .select('id, status, client_id, mission_id, total_ttc, amount_due')
        .eq('user_id', userId)
        .in('id', ids)
        .eq('status', 'envoyee')
        .is('deleted_at', null);
      for (const invoice of toSettle || []) {
        const res = await recordRemainingPayment(supabase, userId, invoice);
        if (res.error) {
          return NextResponse.json({ error: `Paiement non enregistré : ${res.error}` }, { status: 500 });
        }
      }
    }

    const { data, error } = await supabase
      .from('invoices')
      .update({ status: updates.status })
      .eq('user_id', userId)
      .in('id', ids)
      .is('deleted_at', null)
      .select('id');

    if (error) {
      console.error('Bulk update invoices error:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      updated: data?.length || 0,
    });
  } catch (error) {
    console.error('PATCH /api/invoices/bulk error:', error);
    return NextResponse.json(
      { error: 'Erreur lors de la mise a jour' },
      { status: 500 }
    );
  }
}
