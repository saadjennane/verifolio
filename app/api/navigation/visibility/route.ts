import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getUserId } from '@/lib/supabase/auth-helper';
import { HIDEABLE_MENUS, resolveHiddenMenus } from '@/lib/navigation/sidebar-menu';

/** GET /api/navigation/visibility → { hidden: string[] } */
export async function GET() {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { data, error } = await supabase
    .from('user_navigation_preferences')
    .select('tab_key, is_visible')
    .eq('user_id', userId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ hidden: resolveHiddenMenus(data ?? []) });
}

/** PUT /api/navigation/visibility { tab_key, is_visible } */
export async function PUT(request: NextRequest) {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const tabKey = body?.tab_key;
  if (!HIDEABLE_MENUS.some((m) => m.key === tabKey) || typeof body?.is_visible !== 'boolean') {
    return NextResponse.json({ error: 'Menu inconnu' }, { status: 400 });
  }

  const { error } = await supabase
    .from('user_navigation_preferences')
    .upsert({ user_id: userId, tab_key: tabKey, is_visible: body.is_visible }, { onConflict: 'user_id,tab_key' });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
