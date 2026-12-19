// Définitions des tools pour le LLM (OpenAI function calling format)

export const toolDefinitions = [
  {
    type: 'function' as const,
    function: {
      name: 'create_client',
      description: 'Créer un nouveau client. Utiliser quand l\'utilisateur veut ajouter un client. Supporte les champs personnalisés comme ICE, SIRET, etc.',
      parameters: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: ['particulier', 'entreprise'],
            description: 'Type de client',
          },
          nom: {
            type: 'string',
            description: 'Nom du client ou de l\'entreprise',
          },
          email: {
            type: 'string',
            description: 'Email du client (optionnel)',
          },
          telephone: {
            type: 'string',
            description: 'Téléphone du client (optionnel)',
          },
          adresse: {
            type: 'string',
            description: 'Adresse du client (optionnel)',
          },
          custom_fields: {
            type: 'object',
            description: 'Champs personnalisés sous forme {label: valeur}. Ex: {"ICE": "000189568000063", "SIRET": "12345678901234"}',
            additionalProperties: { type: 'string' },
          },
        },
        required: ['type', 'nom'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_clients',
      description: 'Lister tous les clients. Utiliser pour voir les clients existants.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_client',
      description: 'Modifier un client existant. Utiliser pour mettre à jour email, téléphone, adresse ou champs personnalisés.',
      parameters: {
        type: 'object',
        properties: {
          client_id: {
            type: 'string',
            description: 'ID du client (optionnel si client_name fourni)',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client pour recherche (optionnel si client_id fourni)',
          },
          email: {
            type: 'string',
            description: 'Nouvel email',
          },
          telephone: {
            type: 'string',
            description: 'Nouveau téléphone',
          },
          adresse: {
            type: 'string',
            description: 'Nouvelle adresse',
          },
          custom_fields: {
            type: 'object',
            description: 'Champs personnalisés à mettre à jour. Ex: {"ICE": "123456"}',
            additionalProperties: { type: 'string' },
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_client_overview',
      description:
        'Obtenir une vue complète de la situation d\'un client. UTILISER quand l\'utilisateur demande "où en est-on avec [client]", "situation de [client]", "quoi de neuf avec [client]", "news de [client]", "point sur [client]", "résumé [client]". Retourne: infos client, deals actifs, missions en cours, devis/factures récents, et solde financier.',
      parameters: {
        type: 'object',
        properties: {
          client_id: {
            type: 'string',
            description: 'ID du client (optionnel si client_name fourni)',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client pour recherche (optionnel si client_id fourni)',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'create_quote',
      description: 'Créer un nouveau devis pour un client. Le client doit exister. IMPORTANT : Tout devis DOIT être lié à un deal (deal_id obligatoire).',
      parameters: {
        type: 'object',
        properties: {
          client_id: {
            type: 'string',
            description: 'ID du client (UUID)',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client (pour recherche si client_id non fourni)',
          },
          deal_id: {
            type: 'string',
            description: 'ID du deal auquel rattacher ce devis (OBLIGATOIRE - demander à l\'utilisateur si non fourni)',
          },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                description: { type: 'string', description: 'Description de la ligne' },
                quantite: { type: 'number', description: 'Quantité' },
                prix_unitaire: { type: 'number', description: 'Prix unitaire HT' },
                tva_rate: { type: 'number', description: 'Taux de TVA en %' },
              },
              required: ['description', 'quantite', 'prix_unitaire'],
            },
            description: 'Lignes du devis',
          },
          notes: {
            type: 'string',
            description: 'Notes additionnelles (optionnel)',
          },
        },
        required: ['items'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_quotes',
      description: 'Lister les devis. Peut filtrer par statut.',
      parameters: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['brouillon', 'envoye', 'accepted', 'refused'],
            description: 'Filtrer par statut (optionnel)',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_quote_status',
      description: 'Changer le statut d\'un devis. Statuts: brouillon → envoye → accepted/refused. IMPORTANT: Demander confirmation avant de marquer comme accepté ou refusé.',
      parameters: {
        type: 'object',
        properties: {
          quote_id: {
            type: 'string',
            description: 'ID du devis (UUID)',
          },
          quote_numero: {
            type: 'string',
            description: 'Numéro du devis (pour recherche si quote_id non fourni)',
          },
          status: {
            type: 'string',
            enum: ['brouillon', 'envoye', 'accepted', 'refused'],
            description: 'Nouveau statut du devis',
          },
        },
        required: ['status'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'create_invoice',
      description: 'Créer une nouvelle facture pour un client. Le client doit exister. IMPORTANT : Toute facture DOIT être liée à une mission (mission_id obligatoire).',
      parameters: {
        type: 'object',
        properties: {
          client_id: {
            type: 'string',
            description: 'ID du client (UUID)',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client (pour recherche si client_id non fourni)',
          },
          mission_id: {
            type: 'string',
            description: 'ID de la mission à laquelle rattacher cette facture (OBLIGATOIRE - demander à l\'utilisateur si non fourni)',
          },
          quote_id: {
            type: 'string',
            description: 'ID du devis source (optionnel, pour conversion)',
          },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                description: { type: 'string', description: 'Description de la ligne' },
                quantite: { type: 'number', description: 'Quantité' },
                prix_unitaire: { type: 'number', description: 'Prix unitaire HT' },
                tva_rate: { type: 'number', description: 'Taux de TVA en %' },
              },
              required: ['description', 'quantite', 'prix_unitaire'],
            },
            description: 'Lignes de la facture',
          },
          date_echeance: {
            type: 'string',
            description: 'Date d\'échéance (format YYYY-MM-DD)',
          },
          vat_withholding_rate: {
            type: 'number',
            enum: [0, 75, 100],
            description: 'Retenue de TVA à la source par le client, en % de la TVA (0, 75 ou 100). Omis : taux habituel du client. Le client paie alors le TTC moins la TVA retenue.',
          },
          notes: {
            type: 'string',
            description: 'Notes additionnelles (optionnel)',
          },
        },
        required: ['items'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_invoices',
      description: 'Lister les factures avec dates, reste dû et retard. Filtres : statut, numéro, client, mission, factures en retard.',
      parameters: {
        type: 'object',
        properties: {
          numero: {
            type: 'string',
            description: 'Numéro de facture à rechercher (ex: FA-011-26, 011). Recherche partielle supportée.',
          },
          status: {
            type: 'string',
            enum: ['brouillon', 'envoyee', 'payee', 'annulee'],
            description: 'Filtrer par statut (optionnel)',
          },
          overdue: {
            type: 'boolean',
            description: "true = seulement les factures en retard (échéance dépassée, ou 60 jours après l'émission sans échéance)",
          },
          client_id: { type: 'string', description: 'ID du client (optionnel)' },
          mission_id: { type: 'string', description: 'ID de la mission (optionnel)' },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_invoice',
      description: 'Modifier une facture existante (numéro, date, notes, retenue de TVA à la source). La facture doit être en brouillon, sauf pour la seule retenue de TVA.',
      parameters: {
        type: 'object',
        properties: {
          invoice_id: {
            type: 'string',
            description: 'ID de la facture (UUID)',
          },
          invoice_numero: {
            type: 'string',
            description: 'Numéro actuel de la facture (pour recherche)',
          },
          new_numero: {
            type: 'string',
            description: 'Nouveau numéro de facture',
          },
          date_emission: {
            type: 'string',
            description: 'Nouvelle date d\'émission (format YYYY-MM-DD)',
          },
          date_echeance: {
            type: 'string',
            description: 'Nouvelle date d\'échéance (format YYYY-MM-DD)',
          },
          vat_withholding_rate: {
            type: 'number',
            enum: [0, 75, 100],
            description: 'Retenue de TVA à la source (0, 75 ou 100 % de la TVA). Modifiable même si la facture est envoyée.',
          },
          notes: {
            type: 'string',
            description: 'Nouvelles notes',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_invoice_status',
      description: 'Changer le statut d\'une facture. Statuts: brouillon → envoyee → payee/annulee. IMPORTANT: Demander confirmation avant de marquer comme envoyée ou annulée.',
      parameters: {
        type: 'object',
        properties: {
          invoice_id: {
            type: 'string',
            description: 'ID de la facture (UUID)',
          },
          invoice_numero: {
            type: 'string',
            description: 'Numéro de la facture (pour recherche si invoice_id non fourni)',
          },
          status: {
            type: 'string',
            enum: ['brouillon', 'envoyee', 'payee', 'annulee'],
            description: 'Nouveau statut de la facture',
          },
        },
        required: ['status'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'convert_quote_to_invoice',
      description: 'Convertir un devis en facture. Crée une nouvelle facture basée sur le devis.',
      parameters: {
        type: 'object',
        properties: {
          quote_id: {
            type: 'string',
            description: 'ID du devis à convertir (UUID)',
          },
          quote_numero: {
            type: 'string',
            description: 'Numéro du devis (ex: DEV-0001)',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client pour rechercher son devis le plus récent',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'mark_invoice_paid',
      description: "Marquer une facture envoyée comme payée : enregistre aussi l'encaissement du reste dû (date du jour par défaut).",
      parameters: {
        type: 'object',
        properties: {
          invoice_id: {
            type: 'string',
            description: 'ID de la facture (UUID)',
          },
          invoice_numero: {
            type: 'string',
            description: 'Numéro exact de la facture (si invoice_id non fourni)',
          },
          payment_date: { type: 'string', description: 'Date du paiement YYYY-MM-DD (défaut : aujourd’hui)' },
          payment_method: {
            type: 'string',
            enum: ['virement', 'cheque', 'especes', 'cb', 'prelevement', 'autre'],
            description: 'Moyen de paiement (défaut : virement)',
          },
          reference: { type: 'string', description: 'Référence du paiement (optionnel)' },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'send_email',
      description:
        "Envoyer un devis ou une facture par e-mail, PDF joint, depuis l'adresse Gmail de l'utilisateur. Rédige toi-même l'objet et le corps, puis appelle directement l'outil : l'interface montre le brouillon à l'utilisateur, qui peut le modifier, et n'envoie qu'après sa validation. Ne demande pas de confirmation dans le texte avant l'appel.",
      parameters: {
        type: 'object',
        properties: {
          entity_type: {
            type: 'string',
            enum: ['quote', 'invoice'],
            description: 'Type de document à envoyer',
          },
          entity_id: {
            type: 'string',
            description: 'ID du document (UUID)',
          },
          to_email: {
            type: 'string',
            description: 'Destinataire(s), séparés par des virgules',
          },
          subject: {
            type: 'string',
            description: "Objet de l'e-mail",
          },
          body: {
            type: 'string',
            description: "Corps de l'e-mail en texte simple (salutation, message, signature), en français, vouvoiement",
          },
        },
        required: ['entity_type', 'entity_id', 'to_email', 'subject', 'body'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_calendar_events',
      description:
        "Lire l'agenda Google de l'utilisateur entre deux dates (heure du Maroc). Utiliser pour « qu'est-ce que j'ai jeudi », « mon planning de la semaine », « quand est mon rendez-vous avec X ».",
      parameters: {
        type: 'object',
        properties: {
          from: { type: 'string', description: 'Premier jour AAAA-MM-JJ (défaut : aujourd’hui)' },
          to: { type: 'string', description: 'Dernier jour AAAA-MM-JJ inclus (défaut : dans 7 jours)' },
          query: { type: 'string', description: 'Texte ou adresse e-mail à chercher (optionnel)' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'find_free_slots',
      description:
        "Trouver des créneaux libres dans l'agenda (heure du Maroc, jours ouvrés, 9h–19h par défaut). À utiliser avant de proposer une date à un client ou de créer un rendez-vous.",
      parameters: {
        type: 'object',
        properties: {
          from: { type: 'string', description: 'Premier jour AAAA-MM-JJ (défaut : aujourd’hui)' },
          to: { type: 'string', description: 'Dernier jour AAAA-MM-JJ inclus (défaut : dans 7 jours)' },
          duration_minutes: { type: 'number', description: 'Durée voulue en minutes (défaut 60)' },
          day_start: { type: 'string', description: 'Début de journée HH:MM (défaut 09:00)' },
          day_end: { type: 'string', description: 'Fin de journée HH:MM (défaut 19:00)' },
          include_weekends: { type: 'boolean', description: 'Inclure samedi et dimanche (défaut non)' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'create_calendar_event',
      description:
        "Créer un rendez-vous dans l'agenda Google de l'utilisateur, avec invitation des participants. Vérifie d'abord la disponibilité avec find_free_slots ou list_calendar_events, puis appelle directement l'outil : l'utilisateur valide dans l'interface avant toute création. Rattache le rendez-vous au client, deal ou mission concerné quand il est connu.",
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Titre (ex. « Rendez-vous UM6P : spectacle du 20 décembre »)' },
          start: { type: 'string', description: 'Début AAAA-MM-JJTHH:MM, heure du Maroc' },
          end: { type: 'string', description: 'Fin AAAA-MM-JJTHH:MM (sinon duration_minutes)' },
          duration_minutes: { type: 'number', description: 'Durée si pas de fin (défaut 60)' },
          location: { type: 'string', description: 'Lieu ou lien visio (optionnel)' },
          description: { type: 'string', description: 'Notes (optionnel)' },
          attendees: { type: 'string', description: 'Adresses e-mail des invités, séparées par des virgules (optionnel)' },
          send_invitations: { type: 'boolean', description: 'Envoyer les invitations Google aux invités (défaut oui)' },
          client_id: { type: 'string', description: 'Client concerné (optionnel)' },
          deal_id: { type: 'string', description: 'Deal concerné (optionnel)' },
          mission_id: { type: 'string', description: 'Mission concernée (optionnel)' },
        },
        required: ['title', 'start'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_inbox',
      description:
        "Lister les e-mails reçus dans la boîte Gmail de l'utilisateur, déjà triés (résumé, catégorie, urgence, action suggérée, client reconnu). Synchronise la boîte si besoin. Utiliser pour « mes mails », « qui m'a écrit », « à quoi dois-je répondre ».",
      parameters: {
        type: 'object',
        properties: {
          filter: {
            type: 'string',
            enum: ['to_reply', 'clients', 'new', 'all'],
            description: "to_reply (défaut) : en attente de réponse ; clients : e-mails de clients connus ; new : non traités hors notifications ; all : tout",
          },
          limit: { type: 'number', description: 'Nombre maximum (défaut 15)' },
          refresh: { type: 'boolean', description: 'Forcer une synchronisation Gmail immédiate' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_email',
      description: "Lire le texte complet d'un e-mail reçu (avant de rédiger une réponse).",
      parameters: {
        type: 'object',
        properties: {
          email_id: { type: 'string', description: "ID de l'e-mail (email_id donné par list_inbox)" },
        },
        required: ['email_id'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'reply_email',
      description:
        "Répondre à un e-mail reçu, dans la même conversation Gmail, depuis l'adresse de l'utilisateur. Lis d'abord l'e-mail avec get_email, rédige la réponse complète puis appelle directement l'outil : l'utilisateur relit, peut modifier et valide l'envoi dans l'interface. L'e-mail est ensuite marqué comme traité.",
      parameters: {
        type: 'object',
        properties: {
          email_id: { type: 'string', description: "ID de l'e-mail auquel répondre" },
          to: { type: 'string', description: "Destinataire : l'adresse de l'expéditeur de l'e-mail" },
          subject: { type: 'string', description: 'Objet (par défaut « Re: » + objet reçu)' },
          body: {
            type: 'string',
            description: 'Texte de la réponse en texte simple (salutation, message, signature), en français, vouvoiement',
          },
          attach_entity_type: { type: 'string', enum: ['quote', 'invoice'], description: 'Document à joindre (optionnel)' },
          attach_entity_id: { type: 'string', description: 'ID du document à joindre (optionnel)' },
        },
        required: ['email_id', 'to', 'body'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'mark_email_handled',
      description: "Marquer un ou plusieurs e-mails reçus comme traités (ou ignorés) pour qu'ils ne soient plus proposés.",
      parameters: {
        type: 'object',
        properties: {
          email_id: { type: 'string', description: "ID de l'e-mail" },
          email_ids: { type: 'array', items: { type: 'string' }, description: 'Plusieurs IDs' },
          status: { type: 'string', enum: ['handled', 'ignored'], description: 'handled (défaut) ou ignored' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'send_custom_email',
      description:
        "Envoyer un e-mail libre (relance, réponse, suivi, proposition) depuis l'adresse Gmail de l'utilisateur, avec un devis ou une facture en PDF joint si besoin. Rédige le brouillon complet puis appelle directement l'outil : l'utilisateur le relit, peut le modifier, et valide l'envoi dans l'interface.",
      parameters: {
        type: 'object',
        properties: {
          to: {
            type: 'string',
            description: 'Destinataire(s), séparés par des virgules',
          },
          subject: {
            type: 'string',
            description: "Objet de l'e-mail",
          },
          body: {
            type: 'string',
            description: "Corps de l'e-mail en texte simple (salutation, message, signature), en français, vouvoiement",
          },
          attach_entity_type: {
            type: 'string',
            enum: ['quote', 'invoice'],
            description: 'Type du document à joindre (optionnel)',
          },
          attach_entity_id: {
            type: 'string',
            description: 'ID du document à joindre (optionnel)',
          },
        },
        required: ['to', 'subject', 'body'],
      },
    },
  },

  {
    type: 'function' as const,
    function: {
      name: 'get_financial_summary',
      description: 'Résumé des factures CLIENTS calculé sur les paiements réels : qui me doit de l\'argent (reste dû net de retenue de TVA, retards), CA encaissé et facturé HT de l\'année. UTILISER pour "qui me doit de l\'argent", "mes impayés", "factures non payées", "mon CA". La devise est incluse : inutile d\'appeler get_company_settings.',
      parameters: {
        type: 'object',
        properties: {
          query_type: {
            type: 'string',
            enum: ['unpaid', 'revenue', 'by_client', 'all'],
            description: 'Type de requête: unpaid=factures clients impayées (qui me doit), revenue=CA total encaissé, by_client=stats par client, all=résumé complet',
          },
          client_name: {
            type: 'string',
            description: 'Filtrer par nom de client (optionnel)',
          },
          year: {
            type: 'number',
            description: 'Année pour le CA encaissé / facturé (défaut : année en cours)',
          },
        },
        required: ['query_type'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_debts_to_suppliers',
      description: 'Obtenir les dettes envers les FOURNISSEURS (factures fournisseurs impayées). UTILISER quand l\'utilisateur demande "à qui je dois de l\'argent", "mes dettes", "ce que je dois payer", "factures fournisseurs". Retourne les FOURNISSEURS groupés par montant dû.',
      parameters: {
        type: 'object',
        properties: {
          supplier_name: {
            type: 'string',
            description: 'Filtrer par nom de fournisseur (optionnel)',
          },
          include_details: {
            type: 'boolean',
            description: 'Inclure le détail des factures (false par défaut, montre juste le résumé par fournisseur)',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_company_settings',
      description: 'Obtenir les paramètres de l\'entreprise: nom, adresse, email, téléphone, devise, TVA, logo, champs personnalisés. UTILISER pour toute question sur "mon entreprise", "mes paramètres", "ma société", "mes coordonnées".',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_company_settings',
      description: 'Modifier les paramètres de l\'entreprise. UTILISER quand l\'utilisateur veut changer son nom d\'entreprise, adresse, email, téléphone, devise par défaut ou taux de TVA.',
      parameters: {
        type: 'object',
        properties: {
          display_name: {
            type: 'string',
            description: 'Nom de l\'entreprise',
          },
          address: {
            type: 'string',
            description: 'Adresse complète',
          },
          email: {
            type: 'string',
            description: 'Email de contact',
          },
          phone: {
            type: 'string',
            description: 'Téléphone',
          },
          default_currency: {
            type: 'string',
            enum: ['EUR', 'USD', 'GBP', 'CHF', 'MAD'],
            description: 'Devise par défaut',
          },
          default_tax_rate: {
            type: 'number',
            description: 'Taux de TVA par défaut en %',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_custom_fields',
      description: 'Lister les champs personnalisés créés. UTILISER pour voir les champs comme ICE, SIRET, TVA Intracommunautaire, etc.',
      parameters: {
        type: 'object',
        properties: {
          scope: {
            type: 'string',
            enum: ['company', 'client', 'all'],
            description: 'Filtrer par type: company=champs entreprise, client=champs clients, all=tous (défaut)',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'create_custom_field',
      description: 'Créer un nouveau champ personnalisé (ex: ICE, SIRET, TVA Intracommunautaire). Un champ peut s\'appliquer à l\'entreprise et/ou aux clients.',
      parameters: {
        type: 'object',
        properties: {
          label: {
            type: 'string',
            description: 'Libellé du champ (ex: ICE, SIRET, TVA Intra)',
          },
          applies_to_company: {
            type: 'boolean',
            description: 'Ce champ s\'applique à mon entreprise',
          },
          applies_to_client: {
            type: 'boolean',
            description: 'Ce champ s\'applique aux clients',
          },
          company_value: {
            type: 'string',
            description: 'Valeur du champ pour mon entreprise (si applies_to_company=true)',
          },
        },
        required: ['label'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_custom_field_value',
      description: 'Modifier la valeur d\'un champ personnalisé pour l\'entreprise ou un client.',
      parameters: {
        type: 'object',
        properties: {
          field_label: {
            type: 'string',
            description: 'Libellé du champ (ex: ICE)',
          },
          value: {
            type: 'string',
            description: 'Nouvelle valeur',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client (si c\'est pour un client, sinon c\'est pour l\'entreprise)',
          },
        },
        required: ['field_label', 'value'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'delete_custom_field',
      description: 'Supprimer un champ personnalisé.',
      parameters: {
        type: 'object',
        properties: {
          field_label: {
            type: 'string',
            description: 'Libellé du champ à supprimer',
          },
        },
        required: ['field_label'],
      },
    },
  },
  // ============================================================================
  // TEMPLATE TOOLS
  // ============================================================================
  {
    type: 'function' as const,
    function: {
      name: 'list_templates',
      description: 'Lister les modèles de documents (devis, factures). Permet de voir les blocs configurés (header, footer, etc.).',
      parameters: {
        type: 'object',
        properties: {
          document_type: {
            type: 'string',
            enum: ['quote', 'invoice', 'all'],
            description: 'Type de document: quote=devis, invoice=facture, all=tous (défaut)',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_template_blocks',
      description: 'Voir les blocs d\'un template spécifique (header, items, footer, etc.) avec leur contenu.',
      parameters: {
        type: 'object',
        properties: {
          document_type: {
            type: 'string',
            enum: ['quote', 'invoice'],
            description: 'Type de document',
          },
        },
        required: ['document_type'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'add_template_block',
      description: 'Ajouter un bloc à un template. DEMANDER CONFIRMATION avant d\'exécuter car modifie la structure des documents. Exemples: ajouter ICE dans le footer, ajouter mentions légales.',
      parameters: {
        type: 'object',
        properties: {
          document_type: {
            type: 'string',
            enum: ['quote', 'invoice'],
            description: 'Type de document cible',
          },
          block_type: {
            type: 'string',
            enum: ['header', 'company_info', 'client_info', 'items', 'totals', 'footer', 'custom'],
            description: 'Type de bloc',
          },
          content: {
            type: 'string',
            description: 'Contenu du bloc (peut inclure des variables comme {{company.ice}}, {{company.name}}, {{client.name}})',
          },
          position: {
            type: 'string',
            enum: ['start', 'end'],
            description: 'Position: start=début, end=fin (défaut)',
          },
        },
        required: ['document_type', 'block_type', 'content'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_template_block',
      description: 'Modifier le contenu d\'un bloc existant. DEMANDER CONFIRMATION avant d\'exécuter.',
      parameters: {
        type: 'object',
        properties: {
          document_type: {
            type: 'string',
            enum: ['quote', 'invoice'],
            description: 'Type de document',
          },
          block_type: {
            type: 'string',
            enum: ['header', 'company_info', 'client_info', 'items', 'totals', 'footer', 'custom'],
            description: 'Type de bloc à modifier',
          },
          content: {
            type: 'string',
            description: 'Nouveau contenu du bloc',
          },
        },
        required: ['document_type', 'block_type', 'content'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'remove_template_block',
      description: 'Supprimer un bloc d\'un template. DEMANDER CONFIRMATION avant d\'exécuter.',
      parameters: {
        type: 'object',
        properties: {
          document_type: {
            type: 'string',
            enum: ['quote', 'invoice'],
            description: 'Type de document',
          },
          block_type: {
            type: 'string',
            enum: ['header', 'company_info', 'client_info', 'items', 'totals', 'footer', 'custom'],
            description: 'Type de bloc à supprimer',
          },
        },
        required: ['document_type', 'block_type'],
      },
    },
  },
  // ============================================================================
  // CONTACT TOOLS
  // ============================================================================
  {
    type: 'function' as const,
    function: {
      name: 'create_contact',
      description: 'Créer un nouveau contact indépendant. Un contact peut ensuite être lié à un ou plusieurs clients.',
      parameters: {
        type: 'object',
        properties: {
          nom: {
            type: 'string',
            description: 'Nom complet du contact',
          },
          email: {
            type: 'string',
            description: 'Email du contact (optionnel)',
          },
          telephone: {
            type: 'string',
            description: 'Téléphone du contact (optionnel)',
          },
          notes: {
            type: 'string',
            description: 'Notes sur le contact (optionnel)',
          },
        },
        required: ['nom'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_contacts',
      description: 'Lister les contacts. Peut filtrer par client pour voir les contacts liés à un client spécifique.',
      parameters: {
        type: 'object',
        properties: {
          client_id: {
            type: 'string',
            description: 'ID du client pour filtrer (optionnel)',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client pour filtrer (optionnel)',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'link_contact_to_client',
      description: 'Lier un contact existant à un client avec des métadonnées de rôle.',
      parameters: {
        type: 'object',
        properties: {
          contact_id: {
            type: 'string',
            description: 'ID du contact',
          },
          contact_name: {
            type: 'string',
            description: 'Nom du contact (pour recherche si contact_id non fourni)',
          },
          client_id: {
            type: 'string',
            description: 'ID du client',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client (pour recherche si client_id non fourni)',
          },
          role: {
            type: 'string',
            description: 'Rôle/fonction du contact (ex: Directeur Commercial, Comptable)',
          },
          handles_billing: {
            type: 'boolean',
            description: 'Ce contact gère les questions de facturation/paiement',
          },
          handles_ops: {
            type: 'boolean',
            description: 'Ce contact gère les questions opérationnelles',
          },
          handles_management: {
            type: 'boolean',
            description: 'Ce contact gère les validations/décisions',
          },
          is_primary: {
            type: 'boolean',
            description: 'Ce contact est le contact principal pour ce client',
          },
          preferred_channel: {
            type: 'string',
            enum: ['email', 'phone'],
            description: 'Canal de communication préféré',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'unlink_contact_from_client',
      description: 'Supprimer le lien entre un contact et un client (le contact reste dans le système).',
      parameters: {
        type: 'object',
        properties: {
          contact_id: {
            type: 'string',
            description: 'ID du contact',
          },
          contact_name: {
            type: 'string',
            description: 'Nom du contact (pour recherche)',
          },
          client_id: {
            type: 'string',
            description: 'ID du client',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client (pour recherche)',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_contact',
      description: 'Modifier les informations d\'un contact (nom, email, téléphone).',
      parameters: {
        type: 'object',
        properties: {
          contact_id: {
            type: 'string',
            description: 'ID du contact',
          },
          contact_name: {
            type: 'string',
            description: 'Nom du contact (pour recherche si contact_id non fourni)',
          },
          nom: {
            type: 'string',
            description: 'Nouveau nom',
          },
          email: {
            type: 'string',
            description: 'Nouvel email',
          },
          telephone: {
            type: 'string',
            description: 'Nouveau téléphone',
          },
          notes: {
            type: 'string',
            description: 'Nouvelles notes',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_client_contact',
      description: 'Modifier les métadonnées du lien entre un contact et un client (rôle, flags billing/ops/management).',
      parameters: {
        type: 'object',
        properties: {
          contact_id: {
            type: 'string',
            description: 'ID du contact',
          },
          contact_name: {
            type: 'string',
            description: 'Nom du contact (pour recherche)',
          },
          client_id: {
            type: 'string',
            description: 'ID du client',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client (pour recherche)',
          },
          role: {
            type: 'string',
            description: 'Nouveau rôle/fonction',
          },
          handles_billing: {
            type: 'boolean',
            description: 'Gère la facturation',
          },
          handles_ops: {
            type: 'boolean',
            description: 'Gère les opérations',
          },
          handles_management: {
            type: 'boolean',
            description: 'Gère les validations',
          },
          is_primary: {
            type: 'boolean',
            description: 'Contact principal',
          },
          preferred_channel: {
            type: 'string',
            enum: ['email', 'phone'],
            description: 'Canal préféré',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_contact_for_context',
      description: 'Obtenir le meilleur contact pour un contexte donné (FACTURATION, OPERATIONNEL, DIRECTION). Utilise la logique de priorité pour sélectionner le bon contact.',
      parameters: {
        type: 'object',
        properties: {
          client_id: {
            type: 'string',
            description: 'ID du client',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client (pour recherche)',
          },
          context: {
            type: 'string',
            enum: ['FACTURATION', 'OPERATIONNEL', 'DIRECTION'],
            description: 'Contexte pour la sélection du contact',
          },
        },
        required: ['context'],
      },
    },
  },
  // ============================================================================
  // PROPOSAL TOOLS
  // ============================================================================
  {
    type: 'function' as const,
    function: {
      name: 'list_proposal_templates',
      description: 'Lister les templates de propositions commerciales disponibles.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'create_proposal_template',
      description: 'Créer un nouveau template de proposition commerciale.',
      parameters: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: 'Nom du template (ex: Proposition vidéo corporate, Proposition shooting photo)',
          },
          style_key: {
            type: 'string',
            enum: ['classic', 'modern', 'elegant'],
            description: 'Style visuel: classic (sobre), modern (moderne), elegant (raffiné)',
          },
          accent_color: {
            type: 'string',
            description: 'Couleur d\'accent en hex (ex: #1e40af). Défaut: #111111',
          },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'add_template_section',
      description: 'Ajouter une section à un template de proposition. Les sections peuvent contenir des variables {{variable}} qui seront remplacées lors de la création de la proposition.',
      parameters: {
        type: 'object',
        properties: {
          template_id: {
            type: 'string',
            description: 'ID du template',
          },
          template_name: {
            type: 'string',
            description: 'Nom du template (pour recherche si template_id non fourni)',
          },
          title: {
            type: 'string',
            description: 'Titre de la section (ex: Introduction, Notre approche, Tarification)',
          },
          body: {
            type: 'string',
            description: 'Contenu de la section. Peut inclure **gras** et des variables {{variable}}',
          },
          media_type: {
            type: 'string',
            enum: ['none', 'image', 'video'],
            description: 'Type de média à inclure',
          },
          media_url: {
            type: 'string',
            description: 'URL du média (image ou vidéo YouTube/Vimeo)',
          },
        },
        required: ['title', 'body'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_proposals',
      description: 'Lister les propositions commerciales. Peut filtrer par client ou statut.',
      parameters: {
        type: 'object',
        properties: {
          client_id: {
            type: 'string',
            description: 'Filtrer par ID client',
          },
          client_name: {
            type: 'string',
            description: 'Filtrer par nom de client',
          },
          status: {
            type: 'string',
            enum: ['draft', 'sent', 'commented', 'accepted', 'refused'],
            description: 'Filtrer par statut',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'create_proposal',
      description: 'Créer une proposition commerciale pour un deal. IMPORTANT: Toute proposition DOIT être liée à un deal (deal_id obligatoire). Avant de créer, demander quel template utiliser.',
      parameters: {
        type: 'object',
        properties: {
          deal_id: {
            type: 'string',
            description: 'ID du deal auquel rattacher cette proposition (OBLIGATOIRE - demander à l\'utilisateur si non fourni)',
          },
          client_id: {
            type: 'string',
            description: 'ID du client',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client (pour recherche si client_id non fourni)',
          },
          template_id: {
            type: 'string',
            description: 'ID du template à utiliser',
          },
          template_name: {
            type: 'string',
            description: 'Nom du template (pour recherche si template_id non fourni)',
          },
          variables: {
            type: 'object',
            description: 'Valeurs des variables à remplacer dans le template (ex: { "contexte": "scène de vie", "duree": "30 secondes" })',
            additionalProperties: { type: 'string' },
          },
          linked_quote_id: {
            type: 'string',
            description: 'ID d\'un devis à lier (optionnel)',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_client_contacts_for_proposal',
      description: 'Obtenir la liste des contacts d\'un client pour sélectionner les destinataires d\'une proposition.',
      parameters: {
        type: 'object',
        properties: {
          client_id: {
            type: 'string',
            description: 'ID du client',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client (pour recherche)',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'set_proposal_recipients',
      description: 'Définir les destinataires d\'une proposition. Remplace la liste existante.',
      parameters: {
        type: 'object',
        properties: {
          proposal_id: {
            type: 'string',
            description: 'ID de la proposition',
          },
          contact_ids: {
            type: 'array',
            items: { type: 'string' },
            description: 'Liste des IDs de contacts à définir comme destinataires',
          },
        },
        required: ['proposal_id', 'contact_ids'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'set_proposal_status',
      description: 'Changer le statut d\'une proposition. IMPORTANT: Ne pas passer à "sent" sans confirmation explicite de l\'utilisateur.',
      parameters: {
        type: 'object',
        properties: {
          proposal_id: {
            type: 'string',
            description: 'ID de la proposition',
          },
          status: {
            type: 'string',
            enum: ['draft', 'sent'],
            description: 'Nouveau statut. Note: accepted/refused sont définis par le client via le lien public.',
          },
        },
        required: ['proposal_id', 'status'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_proposal_public_link',
      description: 'Obtenir le lien public d\'une proposition pour le partager avec le client.',
      parameters: {
        type: 'object',
        properties: {
          proposal_id: {
            type: 'string',
            description: 'ID de la proposition',
          },
        },
        required: ['proposal_id'],
      },
    },
  },
  // ============================================================================
  // PROPOSAL PAGE EDITING TOOLS
  // ============================================================================
  {
    type: 'function' as const,
    function: {
      name: 'proposal_create_page',
      description: 'Créer une nouvelle page dans une proposition. IMPORTANT: Toujours demander confirmation du titre et du contenu avant de créer.',
      parameters: {
        type: 'object',
        properties: {
          proposal_id: {
            type: 'string',
            description: 'ID de la proposition',
          },
          title: {
            type: 'string',
            description: 'Titre de la page',
          },
          content: {
            type: 'string',
            description: 'Contenu texte de la page (sera converti en format TipTap). Utiliser des paragraphes séparés par des lignes vides.',
          },
        },
        required: ['proposal_id', 'title'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'proposal_update_page',
      description: 'Mettre à jour le contenu d\'une page existante. IMPORTANT: Montrer un aperçu du contenu proposé avant d\'appliquer.',
      parameters: {
        type: 'object',
        properties: {
          proposal_id: {
            type: 'string',
            description: 'ID de la proposition',
          },
          page_id: {
            type: 'string',
            description: 'ID de la page à modifier',
          },
          content: {
            type: 'string',
            description: 'Nouveau contenu texte de la page',
          },
          title: {
            type: 'string',
            description: 'Nouveau titre de la page (optionnel)',
          },
        },
        required: ['proposal_id', 'page_id', 'content'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'proposal_list_pages',
      description: 'Lister les pages d\'une proposition avec leur contenu.',
      parameters: {
        type: 'object',
        properties: {
          proposal_id: {
            type: 'string',
            description: 'ID de la proposition',
          },
        },
        required: ['proposal_id'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'proposal_rewrite_content',
      description: 'Réécrire du contenu dans un style différent (formel, décontracté, persuasif). Retourne le texte réécrit sans l\'appliquer.',
      parameters: {
        type: 'object',
        properties: {
          original_text: {
            type: 'string',
            description: 'Texte original à réécrire',
          },
          style: {
            type: 'string',
            enum: ['formel', 'decontracte', 'persuasif', 'concis'],
            description: 'Style de réécriture souhaité',
          },
        },
        required: ['original_text', 'style'],
      },
    },
  },
  // ============================================================================
  // DEAL TOOLS
  // ============================================================================
  {
    type: 'function' as const,
    function: {
      name: 'create_deal',
      description: 'Créer un nouveau deal (opportunité commerciale) pour un client. Un deal représente une opportunité de vente qui peut aboutir à une mission.',
      parameters: {
        type: 'object',
        properties: {
          client_id: {
            type: 'string',
            description: 'ID du client (UUID)',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client (pour recherche si client_id non fourni)',
          },
          title: {
            type: 'string',
            description: 'Titre du deal (ex: "Vidéo corporate 2024")',
          },
          description: {
            type: 'string',
            description: 'Description détaillée du projet/besoin',
          },
          estimated_amount: {
            type: 'number',
            description: 'Montant estimé du deal HT (MAD par défaut)',
          },
          service_type: {
            type: 'string',
            enum: ['conseil', 'mentalisme'],
            description: "Type de prestation : 'conseil' (missions de conseil) ou 'mentalisme' (spectacles, numéros, sets). À déduire de la demande ; ne pas deviner si c'est ambigu.",
          },
          brief_notes: {
            type: 'string',
            description: 'Brief libre : ce que le client attend, public, déroulé, contraintes (si la demande en donne)',
          },
          performance_dates: {
            type: 'array',
            description: "Mentalisme : date(s) de la prestation (jour J), inscrites à l'agenda. Sans année précisée, prendre la prochaine occurrence de la date.",
            items: {
              type: 'object',
              properties: {
                date: { type: 'string', description: 'AAAA-MM-JJ' },
                time: { type: 'string', description: 'Heure de début HH:MM, seulement si elle est donnée' },
                location: { type: 'string', description: 'Lieu, seulement s’il est donné' },
                note: { type: 'string', description: 'Note courte (ex. cocktail, dîner de gala)' },
              },
              required: ['date'],
            },
          },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_deals',
      description: 'Lister les deals. Peut filtrer par client ou statut.',
      parameters: {
        type: 'object',
        properties: {
          client_id: {
            type: 'string',
            description: 'Filtrer par ID client',
          },
          client_name: {
            type: 'string',
            description: 'Filtrer par nom de client',
          },
          status: {
            type: 'string',
            enum: ['new', 'draft', 'sent', 'won', 'lost', 'archived'],
            description: 'Filtrer par statut',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_deal',
      description: 'Obtenir les détails d\'un deal spécifique avec ses documents et contacts associés.',
      parameters: {
        type: 'object',
        properties: {
          deal_id: {
            type: 'string',
            description: 'ID du deal (UUID)',
          },
        },
        required: ['deal_id'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_deal_status',
      description: 'Changer le statut d\'un deal. Si le statut passe à "won", proposer ensuite de créer une mission.',
      parameters: {
        type: 'object',
        properties: {
          deal_id: {
            type: 'string',
            description: 'ID du deal (UUID)',
          },
          status: {
            type: 'string',
            enum: ['new', 'draft', 'sent', 'won', 'lost', 'archived'],
            description: 'Nouveau statut du deal',
          },
        },
        required: ['deal_id', 'status'],
      },
    },
  },
  // ============================================================================
  // MISSION TOOLS
  // ============================================================================
  {
    type: 'function' as const,
    function: {
      name: 'create_mission',
      description: "Créer une mission depuis un deal GAGNÉ (deal_id). Si le deal n'est pas gagné, l'outil refuse : proposer de le passer en Gagné puis réessayer. Mission directe sans deal (client qui appelle directement) : donner client_id ou client_name, un deal gagné est créé avec la mission.",
      parameters: {
        type: 'object',
        properties: {
          deal_id: {
            type: 'string',
            description: 'ID du deal gagné (UUID)',
          },
          client_id: {
            type: 'string',
            description: 'Mission directe sans deal : ID du client',
          },
          client_name: {
            type: 'string',
            description: 'Mission directe sans deal : nom du client',
          },
          title: {
            type: 'string',
            description: 'Titre de la mission',
          },
          description: {
            type: 'string',
            description: 'Description de la mission',
          },
          estimated_amount: {
            type: 'number',
            description: 'Montant estimé',
          },
          service_type: {
            type: 'string',
            enum: ['conseil', 'mentalisme'],
            description: "Type de prestation : 'conseil' (missions de conseil) ou 'mentalisme' (spectacles, numéros, sets). À déduire de la demande ; ne pas deviner si c'est ambigu.",
          },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_missions',
      description: 'Lister les missions (projets en cours, livrés, à facturer). UTILISER pour "mes missions", "missions en cours", "projets actuels", "est-ce que j\'ai des missions". Pour les missions EN COURS spécifiquement, utiliser status: "in_progress".',
      parameters: {
        type: 'object',
        properties: {
          client_id: {
            type: 'string',
            description: 'Filtrer par ID client',
          },
          client_name: {
            type: 'string',
            description: 'Filtrer par nom de client',
          },
          status: {
            type: 'string',
            enum: ['in_progress', 'delivered', 'to_invoice', 'invoiced', 'paid', 'closed', 'cancelled'],
            description: 'Filtrer par statut. in_progress=en cours, delivered=livrée, to_invoice=à facturer, invoiced=facturée, paid=payée',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_mission',
      description: 'Obtenir les détails d\'une mission spécifique avec ses factures associées.',
      parameters: {
        type: 'object',
        properties: {
          mission_id: {
            type: 'string',
            description: 'ID de la mission (UUID)',
          },
        },
        required: ['mission_id'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_mission_status',
      description: 'Changer le statut d\'une mission. Statuts: in_progress → delivered → to_invoice → invoiced → paid → closed.',
      parameters: {
        type: 'object',
        properties: {
          mission_id: {
            type: 'string',
            description: 'ID de la mission (UUID)',
          },
          status: {
            type: 'string',
            enum: ['in_progress', 'delivered', 'to_invoice', 'invoiced', 'paid', 'closed', 'cancelled'],
            description: 'Nouveau statut de la mission',
          },
        },
        required: ['mission_id', 'status'],
      },
    },
  },
  // ============================================================================
  // BRIEF TOOLS
  // ============================================================================
  {
    type: 'function' as const,
    function: {
      name: 'list_brief_templates',
      description: 'Lister les templates de briefs disponibles.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'create_brief',
      description: 'Créer un brief pour un deal. Un brief permet de collecter des informations détaillées auprès du client.',
      parameters: {
        type: 'object',
        properties: {
          deal_id: {
            type: 'string',
            description: 'ID du deal (UUID)',
          },
          template_id: {
            type: 'string',
            description: 'ID du template de brief à utiliser',
          },
          template_name: {
            type: 'string',
            description: 'Nom du template (pour recherche si template_id non fourni)',
          },
          title: {
            type: 'string',
            description: 'Titre du brief (ex: "Brief projet vidéo")',
          },
        },
        required: ['deal_id', 'title'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_briefs',
      description: 'Lister les briefs. Peut filtrer par deal, client ou statut.',
      parameters: {
        type: 'object',
        properties: {
          deal_id: {
            type: 'string',
            description: 'Filtrer par ID du deal',
          },
          client_id: {
            type: 'string',
            description: 'Filtrer par ID client',
          },
          client_name: {
            type: 'string',
            description: 'Filtrer par nom de client',
          },
          status: {
            type: 'string',
            enum: ['DRAFT', 'SENT', 'RESPONDED'],
            description: 'Filtrer par statut',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'send_brief',
      description: 'Envoyer un brief au client. Génère un lien public et peut envoyer un email.',
      parameters: {
        type: 'object',
        properties: {
          brief_id: {
            type: 'string',
            description: 'ID du brief (UUID)',
          },
          send_email: {
            type: 'boolean',
            description: 'Envoyer un email au client (défaut: true)',
          },
        },
        required: ['brief_id'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_brief_status',
      description: 'Changer le statut d\'un brief. Statuts: DRAFT → SENT → RESPONDED.',
      parameters: {
        type: 'object',
        properties: {
          brief_id: {
            type: 'string',
            description: 'ID du brief (UUID)',
          },
          status: {
            type: 'string',
            enum: ['DRAFT', 'SENT', 'RESPONDED'],
            description: 'Nouveau statut du brief',
          },
        },
        required: ['brief_id', 'status'],
      },
    },
  },
  // ============================================================================
  // REVIEW TOOLS
  // ============================================================================
  {
    type: 'function' as const,
    function: {
      name: 'create_review_request',
      description: "Créer une demande d'avis client à partir d'une facture envoyée (une par facture). Sans contact_ids, renvoie les contacts du client (principal proposé) pour que l'utilisateur choisisse. Crée le lien public ; l'e-mail s'envoie ensuite avec send_custom_email.",
      parameters: {
        type: 'object',
        properties: {
          mission_id: {
            type: 'string',
            description: 'ID de la mission (sa dernière facture envoyée est utilisée si invoice_id absent)',
          },
          invoice_id: {
            type: 'string',
            description: 'ID de la facture envoyée concernée',
          },
          title: {
            type: 'string',
            description: 'Titre de la demande (ex: "Votre avis sur notre collaboration")',
          },
          context_text: {
            type: 'string',
            description: 'Texte de contexte pour le client',
          },
          contact_ids: {
            type: 'array',
            items: { type: 'string' },
            description: "IDs des contacts destinataires, choisis par l'utilisateur (contact principal proposé)",
          },
          confirm_same_mission: {
            type: 'boolean',
            description: "true seulement si l'utilisateur a validé une 2e demande pour la même mission",
          },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_reviews',
      description: 'Lister les avis clients reçus. Peut filtrer par statut de publication.',
      parameters: {
        type: 'object',
        properties: {
          client_id: {
            type: 'string',
            description: 'Filtrer par client',
          },
          is_published: {
            type: 'boolean',
            description: 'Filtrer par statut de publication',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_review_requests',
      description: 'Lister les demandes d\'avis envoyées. Peut filtrer par statut.',
      parameters: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['sent', 'pending', 'responded'],
            description: 'Filtrer par statut',
          },
          client_id: {
            type: 'string',
            description: 'Filtrer par client',
          },
        },
      },
    },
  },
  // ============================================================================
  // PAYMENT TOOLS
  // ============================================================================
  {
    type: 'function' as const,
    function: {
      name: 'create_payment',
      description: 'Enregistrer un paiement. Peut être: un paiement sur facture, une avance client (sans facture), ou un remboursement. IMPORTANT: Un paiement doit être lié à un client OU à une facture.',
      parameters: {
        type: 'object',
        properties: {
          client_id: {
            type: 'string',
            description: 'ID du client (requis si pas de facture)',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client (pour recherche si client_id non fourni)',
          },
          invoice_id: {
            type: 'string',
            description: 'ID de la facture (pour un paiement sur facture)',
          },
          invoice_numero: {
            type: 'string',
            description: 'Numéro de la facture (pour recherche)',
          },
          mission_id: {
            type: 'string',
            description: 'ID de la mission. Obligatoire pour une avance (paiement sans facture) : demander à l’utilisateur laquelle si inconnue.',
          },
          amount: {
            type: 'number',
            description: 'Montant du paiement (positif pour paiement/avance, négatif pour remboursement)',
          },
          payment_date: {
            type: 'string',
            description: 'Date du paiement (format YYYY-MM-DD, défaut: aujourd\'hui)',
          },
          payment_method: {
            type: 'string',
            enum: ['virement', 'cheque', 'especes', 'cb', 'prelevement', 'autre'],
            description: 'Mode de paiement (défaut: virement)',
          },
          payment_type: {
            type: 'string',
            enum: ['payment', 'advance', 'refund'],
            description: 'Type: payment=sur facture, advance=avance client, refund=remboursement',
          },
          reference: {
            type: 'string',
            description: 'Référence (n° chèque, ref virement, etc.)',
          },
          notes: {
            type: 'string',
            description: 'Notes additionnelles',
          },
        },
        required: ['amount'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_payments',
      description: 'Lister les paiements. Peut filtrer par client, facture ou mission.',
      parameters: {
        type: 'object',
        properties: {
          client_id: {
            type: 'string',
            description: 'Filtrer par ID client',
          },
          client_name: {
            type: 'string',
            description: 'Filtrer par nom de client',
          },
          invoice_id: {
            type: 'string',
            description: 'Filtrer par ID facture',
          },
          mission_id: {
            type: 'string',
            description: 'Filtrer par ID mission',
          },
          payment_type: {
            type: 'string',
            enum: ['payment', 'advance', 'refund'],
            description: 'Filtrer par type de paiement',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_payment',
      description: 'Modifier un paiement existant.',
      parameters: {
        type: 'object',
        properties: {
          payment_id: {
            type: 'string',
            description: 'ID du paiement',
          },
          amount: {
            type: 'number',
            description: 'Nouveau montant',
          },
          payment_date: {
            type: 'string',
            description: 'Nouvelle date (format YYYY-MM-DD)',
          },
          payment_method: {
            type: 'string',
            enum: ['virement', 'cheque', 'especes', 'cb', 'prelevement', 'autre'],
            description: 'Nouveau mode de paiement',
          },
          reference: {
            type: 'string',
            description: 'Nouvelle référence',
          },
          notes: {
            type: 'string',
            description: 'Nouvelles notes',
          },
        },
        required: ['payment_id'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'delete_payment',
      description: 'Supprimer un paiement. IMPORTANT: Demander confirmation avant de supprimer.',
      parameters: {
        type: 'object',
        properties: {
          payment_id: {
            type: 'string',
            description: 'ID du paiement à supprimer',
          },
        },
        required: ['payment_id'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_client_payment_balance',
      description: 'Obtenir le solde paiements d\'un client: total facturé, total payé, avances, remboursements et solde restant.',
      parameters: {
        type: 'object',
        properties: {
          client_id: {
            type: 'string',
            description: 'ID du client',
          },
          client_name: {
            type: 'string',
            description: 'Nom du client (pour recherche)',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_mission_payments',
      description: 'Obtenir le résumé des paiements d\'une mission: total facturé, total payé, avances et reste à percevoir.',
      parameters: {
        type: 'object',
        properties: {
          mission_id: {
            type: 'string',
            description: 'ID de la mission',
          },
        },
        required: ['mission_id'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_invoice_payments',
      description: 'Obtenir le résumé des paiements d\'une facture: total payé, reste à payer et liste des paiements.',
      parameters: {
        type: 'object',
        properties: {
          invoice_id: {
            type: 'string',
            description: 'ID de la facture',
          },
          invoice_numero: {
            type: 'string',
            description: 'Numéro de la facture (pour recherche)',
          },
        },
      },
    },
  },
  // ============================================================================
  // TASK TEMPLATE TOOLS
  // ============================================================================
  {
    type: 'function' as const,
    function: {
      name: 'create_task_template',
      description: 'Créer un template de tâches. Un template contient un ensemble de tâches prédéfinies qui peuvent être appliquées d\'un coup à une mission, un deal ou un client.',
      parameters: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: 'Nom du template (ex: "Workflow mission photo", "Onboarding client")',
          },
          description: {
            type: 'string',
            description: 'Description du template (optionnel)',
          },
          target_entity_type: {
            type: 'string',
            enum: ['deal', 'mission', 'client'],
            description: 'Type d\'entité cible (optionnel - si non spécifié, peut être utilisé pour tous types)',
          },
          items: {
            type: 'array',
            description: 'Liste des tâches du template',
            items: {
              type: 'object',
              properties: {
                title: {
                  type: 'string',
                  description: 'Titre de la tâche',
                },
                description: {
                  type: 'string',
                  description: 'Description de la tâche (optionnel)',
                },
                day_offset: {
                  type: 'number',
                  description: 'Délai en jours après application (0 = aujourd\'hui, 7 = dans 7 jours)',
                },
                owner_scope: {
                  type: 'string',
                  enum: ['me', 'client', 'supplier'],
                  description: 'Qui doit faire cette tâche: me (moi), client, supplier (fournisseur)',
                },
                category: {
                  type: 'string',
                  description: 'Catégorie pour regroupement visuel (ex: Administratif, Logistique, Numéros). Défaut: Général',
                },
                subgroup: {
                  type: 'string',
                  description: 'Sous-groupe optionnel au sein de la catégorie (ex: Book Test, Prédiction)',
                },
              },
              required: ['title'],
            },
          },
        },
        required: ['name', 'items'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_task_templates',
      description: 'Lister les templates de tâches disponibles.',
      parameters: {
        type: 'object',
        properties: {
          target_entity_type: {
            type: 'string',
            enum: ['deal', 'mission', 'client'],
            description: 'Filtrer par type d\'entité cible',
          },
          category: {
            type: 'string',
            description: 'Filtrer par catégorie de tâches',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_task_template_categories',
      description: 'Lister les catégories distinctes de templates de tâches. Utile pour voir les groupes disponibles avant d\'ajouter des tâches.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_task_template',
      description: 'Obtenir les détails d\'un template de tâches avec ses items.',
      parameters: {
        type: 'object',
        properties: {
          template_id: {
            type: 'string',
            description: 'ID du template',
          },
          template_name: {
            type: 'string',
            description: 'Nom du template (pour recherche si template_id non fourni)',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_task_template',
      description: 'Modifier un template de tâches existant.',
      parameters: {
        type: 'object',
        properties: {
          template_id: {
            type: 'string',
            description: 'ID du template',
          },
          template_name: {
            type: 'string',
            description: 'Nom du template (pour recherche)',
          },
          name: {
            type: 'string',
            description: 'Nouveau nom',
          },
          description: {
            type: 'string',
            description: 'Nouvelle description',
          },
          target_entity_type: {
            type: 'string',
            enum: ['deal', 'mission', 'client'],
            description: 'Nouveau type d\'entité cible',
          },
          is_active: {
            type: 'boolean',
            description: 'Actif ou non',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'delete_task_template',
      description: 'Supprimer un template de tâches. IMPORTANT: Demander confirmation avant de supprimer.',
      parameters: {
        type: 'object',
        properties: {
          template_id: {
            type: 'string',
            description: 'ID du template',
          },
          template_name: {
            type: 'string',
            description: 'Nom du template (pour recherche)',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'apply_task_template',
      description: 'Appliquer un template de tâches à une entité (mission, deal ou client). Crée toutes les tâches du template d\'un coup.',
      parameters: {
        type: 'object',
        properties: {
          template_id: {
            type: 'string',
            description: 'ID du template',
          },
          template_name: {
            type: 'string',
            description: 'Nom du template (pour recherche si template_id non fourni)',
          },
          entity_type: {
            type: 'string',
            enum: ['deal', 'mission', 'client', 'contact'],
            description: 'Type d\'entité cible',
          },
          entity_id: {
            type: 'string',
            description: 'ID de l\'entité (mission, deal ou client)',
          },
          entity_name: {
            type: 'string',
            description: 'Nom de l\'entité (pour recherche si entity_id non fourni)',
          },
          reference_date: {
            type: 'string',
            description: 'Date de référence pour calculer les échéances (format YYYY-MM-DD, défaut: aujourd\'hui)',
          },
        },
        required: ['entity_type'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_entity_tasks',
      description: 'Obtenir les tâches liées à une entité avec progression (total, terminées, en cours, pourcentage).',
      parameters: {
        type: 'object',
        properties: {
          entity_type: {
            type: 'string',
            enum: ['deal', 'mission', 'client', 'contact', 'invoice'],
            description: 'Type d\'entité',
          },
          entity_id: {
            type: 'string',
            description: 'ID de l\'entité',
          },
          entity_name: {
            type: 'string',
            description: 'Nom de l\'entité (pour recherche si entity_id non fourni)',
          },
        },
        required: ['entity_type'],
      },
    },
  },
  // UI Navigation tool
  {
    type: 'function' as const,
    function: {
      name: 'open_tab',
      description: 'Ouvre une entité dans un nouvel onglet de l\'interface. Utilise ce tool quand l\'utilisateur demande d\'ouvrir, afficher, consulter ou voir une entité spécifique.',
      parameters: {
        type: 'object',
        properties: {
          entity_type: {
            type: 'string',
            enum: ['client', 'invoice', 'quote', 'deal', 'mission', 'proposal', 'brief', 'contact', 'supplier', 'expense'],
            description: 'Type d\'entité à ouvrir',
          },
          entity_id: {
            type: 'string',
            description: 'ID de l\'entité à ouvrir',
          },
          title: {
            type: 'string',
            description: 'Titre à afficher dans l\'onglet (ex: nom du client, numéro de facture)',
          },
        },
        required: ['entity_type', 'entity_id', 'title'],
      },
    },
  },
];

export type ToolName =
  | 'create_client'
  | 'list_clients'
  | 'update_client'
  | 'get_client_overview'
  | 'create_quote'
  | 'list_quotes'
  | 'update_quote_status'
  | 'create_invoice'
  | 'list_invoices'
  | 'update_invoice'
  | 'update_invoice_status'
  | 'convert_quote_to_invoice'
  | 'mark_invoice_paid'
  | 'send_email'
  | 'send_custom_email'
  | 'list_calendar_events'
  | 'find_free_slots'
  | 'create_calendar_event'
  | 'list_inbox'
  | 'get_email'
  | 'reply_email'
  | 'mark_email_handled'
  | 'get_financial_summary'
  | 'get_debts_to_suppliers'
  | 'get_company_settings'
  | 'update_company_settings'
  | 'list_custom_fields'
  | 'create_custom_field'
  | 'update_custom_field_value'
  | 'delete_custom_field'
  | 'list_templates'
  | 'get_template_blocks'
  | 'add_template_block'
  | 'update_template_block'
  | 'remove_template_block'
  | 'create_contact'
  | 'list_contacts'
  | 'link_contact_to_client'
  | 'unlink_contact_from_client'
  | 'update_contact'
  | 'update_client_contact'
  | 'get_contact_for_context'
  | 'list_proposal_templates'
  | 'create_proposal_template'
  | 'add_template_section'
  | 'list_proposals'
  | 'create_proposal'
  | 'get_client_contacts_for_proposal'
  | 'set_proposal_recipients'
  | 'set_proposal_status'
  | 'get_proposal_public_link'
  | 'proposal_create_page'
  | 'proposal_update_page'
  | 'proposal_list_pages'
  | 'proposal_rewrite_content'
  // Deal tools
  | 'create_deal'
  | 'list_deals'
  | 'get_deal'
  | 'update_deal_status'
  // Mission tools
  | 'create_mission'
  | 'list_missions'
  | 'get_mission'
  | 'update_mission_status'
  // Brief tools
  | 'list_brief_templates'
  | 'create_brief'
  | 'list_briefs'
  | 'send_brief'
  | 'update_brief_status'
  // Review tools
  | 'create_review_request'
  | 'list_reviews'
  | 'list_review_requests'
  // Payment tools
  | 'create_payment'
  | 'list_payments'
  | 'update_payment'
  | 'delete_payment'
  | 'get_client_payment_balance'
  | 'get_mission_payments'
  | 'get_invoice_payments'
  // Task template tools
  | 'create_task_template'
  | 'list_task_templates'
  | 'list_task_template_categories'
  | 'get_task_template'
  | 'update_task_template'
  | 'delete_task_template'
  | 'apply_task_template'
  | 'get_entity_tasks'
  // UI Navigation
  | 'open_tab';
