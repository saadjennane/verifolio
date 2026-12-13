import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { renderFrozenDocumentHtml } from '@/lib/pdf/generator';

/**
 * GET /api/document-preview/[type]/[id]
 * Renders a document (invoice/quote) as HTML with the frozen template
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ type: string; id: string }> }
) {
  try {
    const { type, id } = await params;
    const supabase = await createClient();

    // Validate type
    if (type !== 'invoice' && type !== 'quote') {
      return NextResponse.json(
        { error: 'Type invalide (invoice ou quote)' },
        { status: 400 }
      );
    }

    // Get current user
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }

    // Frozen template: the preview is exactly what the client receives (PDF, link, e-mail)
    const html = await renderFrozenDocumentHtml({
      supabase,
      userId: user.id,
      type: type as 'quote' | 'invoice',
      documentId: id,
    });

    if (!html) {
      return NextResponse.json(
        { error: 'Document non trouvé' },
        { status: 404 }
      );
    }

    return new NextResponse(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    });
  } catch (error) {
    console.error('Error generating document preview:', error);
    return NextResponse.json(
      { error: 'Erreur lors de la génération de l\'aperçu' },
      { status: 500 }
    );
  }
}
