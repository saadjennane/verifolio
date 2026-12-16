/**
 * Remplaçants intégrés à l'app de window.confirm / window.alert.
 *   if (!(await appConfirm('Supprimer ce deal ?'))) return;
 *   notify('Mission créée');           // message en bas à droite
 * L'hôte (components/ui/AppDialogsHost) affiche la fenêtre et les messages.
 */
import { toast } from 'sonner';

export interface ConfirmOptions {
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Action destructive (bouton rouge). Détectée automatiquement si non précisée. */
  danger?: boolean;
}

export interface PendingConfirm extends ConfirmOptions {
  message: string;
  resolve: (ok: boolean) => void;
}

type Listener = (pending: PendingConfirm | null) => void;
let listener: Listener | null = null;
let current: PendingConfirm | null = null;

/** Utilisé par l'hôte pour s'abonner aux demandes de confirmation. */
export function subscribeConfirm(fn: Listener): () => void {
  listener = fn;
  fn(current);
  return () => {
    if (listener === fn) listener = null;
  };
}

const DANGER_WORDS = /supprim|annul|définitiv|irréversible|retir|effac|déconnect/i;

export function appConfirm(message: string, options: ConfirmOptions = {}): Promise<boolean> {
  // Sans hôte monté (cas improbable), on garde le comportement du navigateur
  if (!listener) return Promise.resolve(typeof window !== 'undefined' ? window.confirm(message) : false);
  current?.resolve(false);
  return new Promise<boolean>((resolve) => {
    current = {
      message,
      ...options,
      danger: options.danger ?? DANGER_WORDS.test(message),
      resolve: (ok) => {
        current = null;
        listener?.(null);
        resolve(ok);
      },
    };
    listener?.(current);
  });
}

const ERROR_WORDS = /erreur|impossible|échec|echec|invalide|introuvable|refus|n'a pas pu|n’a pas pu|veuillez/i;

/** Message non bloquant (erreur en rouge si le texte l'indique). */
export function notify(message: string, kind?: 'success' | 'error' | 'info'): void {
  const k = kind ?? (ERROR_WORDS.test(message) ? 'error' : 'success');
  if (k === 'error') toast.error(message);
  else if (k === 'success') toast.success(message);
  else toast(message);
}
