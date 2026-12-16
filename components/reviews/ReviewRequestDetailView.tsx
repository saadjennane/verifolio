'use client';

import { useEffect, useState } from 'react';
import { useTabsStore } from '@/lib/stores/tabs-store';
import { Button } from '@/components/ui/Button';
import { Switch } from '@/components/ui/switch';
import { ListCard } from '@/components/ui/list-kit';
import { STATUS_TONE_CLASSES, type StatusTone } from '@/lib/constants/statuses';
import { cn } from '@/lib/utils';
import { Copy, Send, Mail } from 'lucide-react';
import { toast } from 'sonner';

interface ReviewRequestDetail {
  request: {
    id: string;
    title: string;
    context_text: string | null;
    status: string;
    sent_at: string;
    last_reminded_at: string | null;
    public_token: string;
  };
  recipients: Array<{
    id: string;
    email: string;
    status: string;
    sent_at: string;
    responded_at: string | null;
  }>;
  reviews: Array<{
    id: string;
    reviewer_name: string | null;
    reviewer_email: string;
    rating_overall: number | null;
    comment: string;
    reliability_level: string;
    reliability_score: number;
    is_published: boolean;
    created_at: string;
  }>;
}

const STATUS_LABELS: Record<string, { label: string; tone: StatusTone }> = {
  sent: { label: 'Envoyé', tone: 'sent' },
  opened: { label: 'Ouvert', tone: 'progress' },
  responded: { label: 'Répondu', tone: 'done' },
};

function sectionTitle(label: string, bar?: string, count?: number) {
  return (
    <div className="flex items-center gap-3">
      {bar && <span aria-hidden="true" className={`h-5 w-1 rounded-full ${bar}`} />}
      <h2 className="text-[15px] font-semibold text-foreground">{label}</h2>
      {count !== undefined && <span className="text-[13px] text-muted-foreground">{count}</span>}
    </div>
  );
}

const pill = 'inline-flex h-6 items-center rounded-md px-2 text-[12px] font-medium';

export function ReviewRequestDetailView({ id }: { id: string }) {
  const { openTab } = useTabsStore();
  const goToReviews = () => openTab({ type: 'reviews', path: '/reviews', title: 'Reviews' }, true);
  const [data, setData] = useState<ReviewRequestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [reminding, setReminding] = useState(false);

  useEffect(() => {
    fetchData();
  }, [id]);

  async function fetchData() {
    try {
      setLoading(true);
      const res = await fetch(`/api/reviews/requests/${id}`);
      const result = await res.json();
      setData(result);
    } catch (error) {
      console.error('Error fetching request:', error);
      toast.error('Erreur lors du chargement');
    } finally {
      setLoading(false);
    }
  }

  async function handleRemind() {
    try {
      setReminding(true);
      const res = await fetch(`/api/reviews/requests/${id}/remind`, {
        method: 'POST',
      });

      if (res.ok) {
        toast.success('Relance effectuée');
        fetchData();
      } else {
        const error = await res.json();
        toast.error(error.error || 'Erreur lors de la relance');
      }
    } catch (error) {
      console.error('Error reminding:', error);
      toast.error('Erreur lors de la relance');
    } finally {
      setReminding(false);
    }
  }

  function copyPublicLink() {
    const link = `${window.location.origin}/r/${data?.request.public_token}`;
    navigator.clipboard.writeText(link);
    toast.success('Lien copié');
  }

  function copyReminderMessage() {
    const link = `${window.location.origin}/r/${data?.request.public_token}`;
    const message = `Bonjour,

Je me permets de vous relancer concernant ma demande d'avis sur notre collaboration récente.

Votre retour est très important pour moi et ne vous prendra que quelques minutes.

Vous pouvez laisser votre avis en suivant ce lien :
${link}

Merci d'avance pour votre temps.

Cordialement`;

    navigator.clipboard.writeText(message);
    toast.success('Message copié');
  }

  async function togglePublishReview(reviewId: string, currentStatus: boolean) {
    try {
      const res = await fetch(`/api/reviews/${reviewId}/publish`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_published: !currentStatus }),
      });

      if (res.ok) {
        toast.success(
          !currentStatus ? 'Avis publié' : 'Avis dépublié'
        );
        fetchData();
      }
    } catch (error) {
      console.error('Error toggling publish:', error);
      toast.error('Erreur lors de la mise à jour');
    }
  }

  const backLink = (
    <button type="button" onClick={goToReviews} className="w-fit text-sm text-muted-foreground hover:text-foreground">
      ← Retour
    </button>
  );

  if (loading) {
    return (
      <div className="h-full overflow-auto">
        <div className="mx-auto flex max-w-5xl flex-col gap-8 px-8 py-8">
          {backLink}
          <ListCard className="p-5">
            <p className="text-sm text-muted-foreground">Chargement...</p>
          </ListCard>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="h-full overflow-auto">
        <div className="mx-auto flex max-w-5xl flex-col gap-8 px-8 py-8">
          {backLink}
          <ListCard className="p-5">
            <p className="text-sm text-muted-foreground">Demande introuvable</p>
          </ListCard>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-8 py-8">
        {/* Header */}
        <div className="flex flex-col gap-4">
          {backLink}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="truncate text-2xl font-bold text-foreground">{data.request.title}</h1>
              <p className="text-sm text-muted-foreground">
                Envoyée le {new Date(data.request.sent_at).toLocaleDateString('fr-FR')}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={copyPublicLink}>
                <Copy className="mr-2 h-4 w-4" />
                Copier le lien
              </Button>
              {data.request.status !== 'responded' && (
                <Button onClick={handleRemind} disabled={reminding}>
                  <Send className="mr-2 h-4 w-4" />
                  Relancer
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Contexte mission */}
        <section className="flex flex-col gap-3">
          {sectionTitle('Contexte de la mission')}
          <ListCard className="p-5">
            {data.request.context_text ? (
              <p className="whitespace-pre-wrap text-sm text-foreground">{data.request.context_text}</p>
            ) : (
              <p className="text-sm text-muted-foreground">Aucun contexte fourni</p>
            )}
          </ListCard>
        </section>

        {/* Destinataires */}
        <section className="flex flex-col gap-3">
          {sectionTitle('Destinataires', 'bg-[#0067d6]', data.recipients.length)}
          <ListCard className="divide-y divide-border">
            {data.recipients.map((recipient) => {
              const statusInfo = STATUS_LABELS[recipient.status] || STATUS_LABELS.sent;
              return (
                <div
                  key={recipient.id}
                  className="flex items-center justify-between gap-4 px-5 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Mail className="h-4 w-4 flex-none text-muted-foreground" />
                    <span className="truncate text-sm font-medium text-foreground">{recipient.email}</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className={cn(pill, STATUS_TONE_CLASSES[statusInfo.tone])}>{statusInfo.label}</span>
                    {recipient.responded_at && (
                      <span className="text-sm text-muted-foreground">
                        {new Date(recipient.responded_at).toLocaleDateString('fr-FR')}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </ListCard>
        </section>

        {/* Relance */}
        {data.request.status !== 'responded' && (
          <section className="flex flex-col gap-3">
            {sectionTitle('Message de relance', 'bg-[#fdab3d]')}
            <ListCard className="flex flex-col items-start gap-4 p-5">
              <p className="text-sm text-muted-foreground">
                Copiez ce message pour relancer vos contacts par email ou autre canal.
              </p>
              <Button variant="outline" onClick={copyReminderMessage}>
                <Copy className="mr-2 h-4 w-4" />
                Copier le message de relance
              </Button>
              {data.request.last_reminded_at && (
                <p className="text-sm text-muted-foreground">
                  Dernière relance le{' '}
                  {new Date(data.request.last_reminded_at).toLocaleDateString('fr-FR')}
                </p>
              )}
            </ListCard>
          </section>
        )}

        {/* Avis reçus */}
        {data.reviews.length > 0 && (
          <section className="flex flex-col gap-3">
            {sectionTitle('Avis reçus', 'bg-[#00c875]', data.reviews.length)}
            <div className="flex flex-col gap-3">
              {data.reviews.map((review) => (
                <ListCard key={review.id} className="flex flex-col gap-3 p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="font-medium text-foreground">
                        {review.reviewer_name || 'Anonyme'}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {review.reviewer_email}
                      </div>
                      {review.rating_overall && (
                        <div className="mt-1 flex items-center gap-1">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <span
                              key={i}
                              className={
                                i < review.rating_overall!
                                  ? 'text-[#fdab3d]'
                                  : 'text-muted-foreground/40'
                              }
                            >
                              ★
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="flex flex-col items-end gap-1">
                        <div className="text-sm text-muted-foreground">
                          Fiabilité: {review.reliability_score}/100
                        </div>
                        <span className={cn(pill, 'bg-muted text-foreground')}>{review.reliability_level}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-foreground">
                          {review.is_published ? 'Publié' : 'Non publié'}
                        </span>
                        <Switch
                          checked={review.is_published}
                          onCheckedChange={() =>
                            togglePublishReview(review.id, review.is_published)
                          }
                        />
                      </div>
                    </div>
                  </div>
                  <p className="whitespace-pre-wrap text-sm text-foreground">{review.comment}</p>
                  <div className="text-xs text-muted-foreground">
                    Reçu le {new Date(review.created_at).toLocaleDateString('fr-FR')}
                  </div>
                </ListCard>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
