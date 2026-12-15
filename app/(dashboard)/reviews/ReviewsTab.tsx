'use client';

import { useEffect, useState } from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  InitialsAvatar,
  ListCard,
  NameAvatar,
  StatusCell,
  formatShortDate,
} from '@/components/ui/list-kit';
import { STATUS_TONE_TEXT, type StatusTone } from '@/lib/constants/statuses';
import { Star } from 'lucide-react';

interface Review {
  id: string;
  reviewer_name: string | null;
  reviewer_email: string;
  reviewer_company: string | null;
  rating_overall: number | null;
  comment: string;
  reliability_level: 'low' | 'medium' | 'high';
  is_published: boolean;
  created_at: string;
  client_id: string;
}

interface ClientRef {
  id: string;
  nom: string;
}

const RELIABILITY_LABELS: Record<string, { label: string; tone: StatusTone }> = {
  low: { label: 'Faible', tone: 'late' },
  medium: { label: 'Moyenne', tone: 'progress' },
  high: { label: 'Élevée', tone: 'done' },
};

const selectClass = 'h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground';

export default function ReviewsTab() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [clients, setClients] = useState<Record<string, ClientRef>>({});
  const [loading, setLoading] = useState(true);

  // Filtres
  const [filterPublished, setFilterPublished] = useState<string>('all');
  const [filterMinRating, setFilterMinRating] = useState<string>('all');

  useEffect(() => {
    fetchReviews();
  }, []);

  async function fetchReviews() {
    try {
      setLoading(true);

      const res = await fetch('/api/reviews');
      const data = await res.json();

      if (data.reviews) {
        setReviews(data.reviews);

        // Récupérer les clients
        const resClients = await fetch('/api/clients');
        const dataClients = await resClients.json();
        if (dataClients.clients) {
          const clientsMap: Record<string, ClientRef> = {};
          for (const client of dataClients.clients as ClientRef[]) {
            clientsMap[client.id] = client;
          }
          setClients(clientsMap);
        }
      }
    } catch (error) {
      console.error('Error fetching reviews:', error);
    } finally {
      setLoading(false);
    }
  }

  async function togglePublish(reviewId: string, currentStatus: boolean) {
    try {
      const res = await fetch(`/api/reviews/${reviewId}/publish`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_published: !currentStatus }),
      });

      if (res.ok) {
        setReviews((prev) =>
          prev.map((r) =>
            r.id === reviewId ? { ...r, is_published: !currentStatus } : r
          )
        );
      }
    } catch (error) {
      console.error('Error toggling publish:', error);
    }
  }

  // Filtrage
  const filteredReviews = reviews.filter((review) => {
    // Filtre published
    if (filterPublished === 'published' && !review.is_published) return false;
    if (filterPublished === 'unpublished' && review.is_published) return false;

    // Filtre note minimale
    if (filterMinRating !== 'all') {
      const minRating = parseInt(filterMinRating, 10);
      if (!review.rating_overall || review.rating_overall < minRating) return false;
    }

    return true;
  });

  const rated = reviews.filter((r) => r.rating_overall);
  const average = rated.length
    ? rated.reduce((sum, r) => sum + (r.rating_overall || 0), 0) / rated.length
    : null;
  const publishedCount = reviews.filter((r) => r.is_published).length;

  if (loading) {
    return <div className="p-8 text-center text-muted-foreground">Chargement…</div>;
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          {reviews.length} avis · {publishedCount} publié{publishedCount > 1 ? 's' : ''}
          {average !== null && (
            <> · note moyenne {average.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}/5</>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Publication"
            value={filterPublished}
            onChange={(e) => setFilterPublished(e.target.value)}
            className={selectClass}
          >
            <option value="all">Publication : tous</option>
            <option value="published">Publiés</option>
            <option value="unpublished">Non publiés</option>
          </select>
          <select
            aria-label="Note minimale"
            value={filterMinRating}
            onChange={(e) => setFilterMinRating(e.target.value)}
            className={selectClass}
          >
            <option value="all">Toutes les notes</option>
            <option value="4">≥ 4 étoiles</option>
            <option value="5">5 étoiles</option>
          </select>
        </div>
      </div>

      {filteredReviews.length === 0 ? (
        <ListCard className="p-8 text-center text-muted-foreground">Aucun avis trouvé.</ListCard>
      ) : (
        <ListCard>
          <Table className="table-fixed">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[24%]">Auteur</TableHead>
                <TableHead className="w-[18%]">Client</TableHead>
                <TableHead className="w-16">Note</TableHead>
                <TableHead>Avis</TableHead>
                <TableHead className="w-24">Fiabilité</TableHead>
                <TableHead className="w-24 text-right">Reçu</TableHead>
                <TableHead className="w-32 text-center">Publication</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredReviews.map((review) => {
                const client = clients[review.client_id];
                const reliability = RELIABILITY_LABELS[review.reliability_level] ?? RELIABILITY_LABELS.medium;
                const name = review.reviewer_name || 'Anonyme';
                const secondary = [review.reviewer_company, review.reviewer_email].filter(Boolean).join(' · ');

                return (
                  <TableRow key={review.id}>
                    <TableCell>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <InitialsAvatar name={name} />
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate font-medium text-foreground" title={name}>{name}</span>
                          {secondary && (
                            <span className="truncate text-xs text-muted-foreground" title={secondary}>{secondary}</span>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <NameAvatar name={client?.nom} />
                    </TableCell>
                    <TableCell>
                      {review.rating_overall ? (
                        <span className="inline-flex items-center gap-1 font-medium tabular-nums text-foreground">
                          <Star className="h-4 w-4 fill-[#fdab3d] text-[#fdab3d]" aria-hidden="true" />
                          {review.rating_overall}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <p className="truncate text-[13px] text-muted-foreground" title={review.comment}>
                        {review.comment}
                      </p>
                    </TableCell>
                    <TableCell className={`text-[13px] font-medium ${STATUS_TONE_TEXT[reliability.tone]}`}>
                      {reliability.label}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">{formatShortDate(review.created_at)}</TableCell>
                    <StatusCell
                      tone={review.is_published ? 'done' : 'draft'}
                      label={review.is_published ? 'Publié' : 'Non publié'}
                      className="p-0"
                    >
                      <button
                        type="button"
                        role="switch"
                        aria-checked={review.is_published}
                        aria-label={review.is_published ? 'Retirer l’avis de la publication' : 'Publier l’avis'}
                        title={review.is_published ? 'Cliquer pour retirer de la publication' : 'Cliquer pour publier'}
                        onClick={() => togglePublish(review.id, review.is_published)}
                        className="h-[60px] w-full px-2 text-[13px] font-medium transition-opacity hover:opacity-80"
                      >
                        {review.is_published ? 'Publié' : 'Non publié'}
                      </button>
                    </StatusCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </ListCard>
      )}
    </div>
  );
}
