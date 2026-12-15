import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { listMovements } from '@/lib/treasury/movements';

/**
 * GET /api/treasury/movements
 * List treasury movements with filters
 * Query params: from_date, to_date, direction, movement_type, payment_method, counterpart_id, search
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: userData } = await supabase.auth.getUser();

    if (!userData.user) {
      return NextResponse.json({ error: 'Non authentifie' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);

    const { data, error } = await listMovements(supabase, userData.user.id, {
      from_date: searchParams.get('from_date'),
      to_date: searchParams.get('to_date'),
      direction: searchParams.get('direction'),
      movement_type: searchParams.get('movement_type'),
      payment_method: searchParams.get('payment_method'),
      counterpart_id: searchParams.get('counterpart_id'),
      search: searchParams.get('search'),
    });

    if (error) {
      console.error('GET /api/treasury/movements error:', error);
      return NextResponse.json({ error: 'Erreur lors du chargement' }, { status: 500 });
    }

    return NextResponse.json({ data });
  } catch (error) {
    console.error('GET /api/treasury/movements error:', error);
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}
