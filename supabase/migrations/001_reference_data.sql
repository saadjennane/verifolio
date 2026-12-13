-- ============================================================================
-- 001 — Reference data (system rows, no user data)
--
-- Extracted from the INSERT statements of archived migrations 022–076:
-- badge definitions and types, tag colours, AI rules, default proposal
-- template, job profiles and their variables, system structure templates.
-- Production had lost them (all tables were empty on 2026-12-13).
-- ============================================================================

-- from 022_badges_tags_system.sql (badge_definitions)
INSERT INTO badge_definitions (code, label, variant, description, auto_trigger) VALUES
  ('urgent', 'URGENT', 'red', 'Deal/Mission urgent (date proche ou manuel)', 'urgent_date'),
  ('vip', 'VIP', 'yellow', 'Client VIP (manuel uniquement)', null),
  ('review', 'REVIEW', 'blue', 'Modifications demandées après envoi (auto SENT → DRAFT)', 'review_needed');

-- from 026_ai_rules_and_suggestions.sql (ai_rules)
INSERT INTO ai_rules (rule_type, action_category, action_name, description, requires_user_confirmation) VALUES
  -- CE QUE L'IA PEUT FAIRE (avec confirmation)
  ('allowed', 'document_generation', 'generate_invoice', 'Générer un brouillon de facture pour une mission livrée', true),
  ('allowed', 'document_generation', 'generate_quote', 'Générer un brouillon de devis pour un deal', true),
  ('allowed', 'email_send', 'suggest_reminder', 'Suggérer l''envoi d''une relance client', true),
  ('allowed', 'analysis', 'detect_transitions', 'Détecter des transitions logiques dans le workflow', false),
  ('allowed', 'analysis', 'suggest_actions', 'Proposer des actions contextuelles', false),
  ('allowed', 'analysis', 'prioritize_urgent', 'Suggérer la priorisation de deals urgents', false),
  ('allowed', 'content_generation', 'draft_proposal', 'Rédiger un brouillon de proposition', true),
  ('allowed', 'content_generation', 'draft_email', 'Rédiger un brouillon d''email', true),

  -- CE QUE L'IA NE PEUT PAS FAIRE (interdit sans confirmation utilisateur)
  ('forbidden', 'status_change', 'change_deal_status', 'Changer le statut d''un deal automatiquement', true),
  ('forbidden', 'status_change', 'change_mission_status', 'Changer le statut d''une mission automatiquement', true),
  ('forbidden', 'document_send', 'send_document', 'Envoyer un document sans confirmation', true),
  ('forbidden', 'financial_action', 'mark_invoice_paid', 'Marquer une facture comme payée', true),
  ('forbidden', 'financial_action', 'create_payment', 'Créer un paiement automatiquement', true),
  ('forbidden', 'email_send', 'send_email', 'Envoyer un email sans confirmation', true),
  ('forbidden', 'data_deletion', 'delete_entity', 'Supprimer une entité (deal, mission, client)', true);

-- from 032_badges_tags_system.sql (badge_types)
INSERT INTO badge_types (id, label, variant, is_automatic, description) VALUES
  ('en_retard', 'EN RETARD', 'red', true, 'Affiché automatiquement si tâche échue, mission en retard ou facture impayée'),
  ('urgent', 'URGENT', 'red', false, 'À traiter en priorité'),
  ('important', 'IMPORTANT', 'yellow', false, 'Nécessite une attention particulière'),
  ('attente_client', 'EN ATTENTE CLIENT', 'blue', false, 'En attente d''une action du client'),
  ('relance', 'À RELANCER', 'yellow', false, 'Nécessite une relance'),
  ('bloque', 'BLOQUÉ', 'red', false, 'Bloqué par un obstacle'),
  ('opportunite', 'OPPORTUNITÉ', 'green', false, 'Opportunité de vente additionnelle')
ON CONFLICT (id) DO NOTHING;

-- from 032_badges_tags_system.sql (tag_colors)
INSERT INTO tag_colors (id, label, hex_value, tailwind_class) VALUES
  ('gray', 'Gris', '#6B7280', 'bg-gray-200 text-gray-800'),
  ('red', 'Rouge', '#EF4444', 'bg-red-200 text-red-800'),
  ('orange', 'Orange', '#F97316', 'bg-orange-200 text-orange-800'),
  ('yellow', 'Jaune', '#F59E0B', 'bg-yellow-200 text-yellow-800'),
  ('green', 'Vert', '#10B981', 'bg-green-200 text-green-800'),
  ('blue', 'Bleu', '#3B82F6', 'bg-blue-200 text-blue-800'),
  ('indigo', 'Indigo', '#6366F1', 'bg-indigo-200 text-indigo-800'),
  ('purple', 'Violet', '#8B5CF6', 'bg-purple-200 text-purple-800'),
  ('pink', 'Rose', '#EC4899', 'bg-pink-200 text-pink-800')
ON CONFLICT (id) DO NOTHING;

-- from 044_default_proposal_template.sql (proposal_templates)
INSERT INTO proposal_templates (
  id,
  owner_user_id,
  name,
  description,
  theme,
  is_default,
  is_system,
  created_at,
  updated_at
) VALUES (
  '00000000-0000-0000-0000-000000000001',
  NULL,
  'Verifolio - Standard',
  'Template standard avec mise en page classique. Sections personnalisables avec variables dynamiques.',
  '{"primaryColor": "#111111", "accentColor": "#3B82F6", "font": "Inter"}'::jsonb,
  true,
  true,
  NOW(),
  NOW()
) ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  theme = EXCLUDED.theme,
  updated_at = NOW();

-- from 044_default_proposal_template.sql (proposal_template_sections)
INSERT INTO proposal_template_sections (
  id,
  template_id,
  title,
  body,
  position,
  is_enabled,
  created_at,
  updated_at
) VALUES (
  '00000000-0000-0000-0001-000000000001',
  '00000000-0000-0000-0000-000000000001',
  'Introduction',
  'Bonjour {{contact_name}},

Nous avons le plaisir de vous présenter notre proposition pour **{{deal_title}}**.

Cette proposition a été préparée par {{company_name}} pour répondre aux besoins exprimés par {{client_name}}.

Nous restons à votre disposition pour toute question.',
  0,
  true,
  NOW(),
  NOW()
) ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  body = EXCLUDED.body,
  position = EXCLUDED.position,
  updated_at = NOW();

-- from 044_default_proposal_template.sql (proposal_template_sections)
INSERT INTO proposal_template_sections (
  id,
  template_id,
  title,
  body,
  position,
  is_enabled,
  created_at,
  updated_at
) VALUES (
  '00000000-0000-0000-0001-000000000002',
  '00000000-0000-0000-0000-000000000001',
  'Contexte & Besoin',
  '**Contexte**

{{client_name}} souhaite [décrire le contexte du projet].

**Besoin identifié**

Suite à nos échanges, nous avons identifié les besoins suivants :
- [Besoin 1]
- [Besoin 2]
- [Besoin 3]

**Objectifs**

Les objectifs principaux de ce projet sont :
- [Objectif 1]
- [Objectif 2]',
  1,
  true,
  NOW(),
  NOW()
) ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  body = EXCLUDED.body,
  position = EXCLUDED.position,
  updated_at = NOW();

-- from 044_default_proposal_template.sql (proposal_template_sections)
INSERT INTO proposal_template_sections (
  id,
  template_id,
  title,
  body,
  position,
  is_enabled,
  created_at,
  updated_at
) VALUES (
  '00000000-0000-0000-0001-000000000003',
  '00000000-0000-0000-0000-000000000001',
  'Notre Offre & Approche',
  '**Notre approche**

Pour répondre à vos besoins, {{company_name}} propose une approche structurée en plusieurs phases :

**Phase 1 : Analyse**
- Audit de l''existant
- Définition des spécifications

**Phase 2 : Réalisation**
- Développement / Production
- Tests et validation

**Phase 3 : Livraison**
- Mise en production
- Formation et documentation',
  2,
  true,
  NOW(),
  NOW()
) ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  body = EXCLUDED.body,
  position = EXCLUDED.position,
  updated_at = NOW();

-- from 044_default_proposal_template.sql (proposal_template_sections)
INSERT INTO proposal_template_sections (
  id,
  template_id,
  title,
  body,
  position,
  is_enabled,
  created_at,
  updated_at
) VALUES (
  '00000000-0000-0000-0001-000000000004',
  '00000000-0000-0000-0000-000000000001',
  'Détails de la Prestation',
  '**Livrables inclus**

- [Livrable 1]
- [Livrable 2]
- [Livrable 3]

**Ce qui est inclus**

- Support pendant la durée du projet
- Révisions selon les modalités définies
- Documentation technique

**Ce qui n''est pas inclus**

- [Élément non inclus 1]
- [Élément non inclus 2]',
  3,
  true,
  NOW(),
  NOW()
) ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  body = EXCLUDED.body,
  position = EXCLUDED.position,
  updated_at = NOW();

-- from 044_default_proposal_template.sql (proposal_template_sections)
INSERT INTO proposal_template_sections (
  id,
  template_id,
  title,
  body,
  position,
  is_enabled,
  created_at,
  updated_at
) VALUES (
  '00000000-0000-0000-0001-000000000005',
  '00000000-0000-0000-0000-000000000001',
  'Planning & Modalités',
  '**Planning prévisionnel**

- **Démarrage** : À définir
- **Phase 1** : [Durée]
- **Phase 2** : [Durée]
- **Livraison finale** : [Date estimée]

**Modalités de collaboration**

- Points d''avancement réguliers
- Communication par email / visio
- Accès à un espace de suivi partagé

**Prérequis**

Pour le bon déroulement du projet, {{client_name}} s''engage à :
- Fournir les éléments nécessaires dans les délais convenus
- Désigner un interlocuteur principal',
  4,
  true,
  NOW(),
  NOW()
) ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  body = EXCLUDED.body,
  position = EXCLUDED.position,
  updated_at = NOW();

-- from 044_default_proposal_template.sql (proposal_template_sections)
INSERT INTO proposal_template_sections (
  id,
  template_id,
  title,
  body,
  position,
  is_enabled,
  created_at,
  updated_at
) VALUES (
  '00000000-0000-0000-0001-000000000006',
  '00000000-0000-0000-0000-000000000001',
  'Tarif & Conditions',
  '**Tarification**

Le montant total de cette prestation s''élève à **[MONTANT] € HT**.

**Conditions de paiement**

- Acompte de 30% à la signature
- Solde à la livraison
- Paiement à 30 jours

**Validité**

Cette proposition est valable 30 jours à compter de sa date d''émission.

**Conditions générales**

Les conditions générales de vente de {{company_name}} s''appliquent à cette proposition.',
  5,
  true,
  NOW(),
  NOW()
) ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  body = EXCLUDED.body,
  position = EXCLUDED.position,
  updated_at = NOW();

-- from 044_default_proposal_template.sql (proposal_template_sections)
INSERT INTO proposal_template_sections (
  id,
  template_id,
  title,
  body,
  position,
  is_enabled,
  created_at,
  updated_at
) VALUES (
  '00000000-0000-0000-0001-000000000007',
  '00000000-0000-0000-0000-000000000001',
  'Conclusion',
  'Nous espérons que cette proposition répond à vos attentes.

{{company_name}} se tient à votre disposition pour tout complément d''information.

Pour accepter cette proposition, vous pouvez utiliser les boutons ci-dessous.

Au plaisir de collaborer avec {{client_name}}.

Cordialement,
**{{company_name}}**',
  6,
  true,
  NOW(),
  NOW()
) ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  body = EXCLUDED.body,
  position = EXCLUDED.position,
  updated_at = NOW();

-- from 050_job_profiles_seed.sql (job_profiles)
INSERT INTO job_profiles (id, label, category, position) VALUES
  ('mentalist', 'Mentaliste / Magicien / Animateur', 'event', 1),
  ('musician', 'Musicien / Groupe / DJ', 'event', 2),
  ('event_agency', 'Événementiel (agence / organisateur)', 'event', 3),
  ('consultant', 'Consultant (stratégie / ops / RH / finance)', 'b2b', 10),
  ('coach', 'Coach / Formateur', 'b2b', 11),
  ('marketing', 'Prestataire marketing / growth', 'b2b', 12),
  ('developer', 'Développeur web / mobile', 'tech', 20),
  ('nocode', 'No-code / Automations', 'tech', 21),
  ('photographer', 'Photographe / Vidéaste', 'creative', 30),
  ('designer', 'Designer UI/UX / Graphiste', 'creative', 31),
  ('copywriter', 'Rédacteur / Copywriter', 'creative', 32),
  ('community_manager', 'Community Manager', 'creative', 33),
  ('video_editor', 'Monteur vidéo / Motion design', 'creative', 34),
  ('architect', 'Architecte / Décorateur', 'field', 40),
  ('artisan', 'Artisan / Travaux', 'field', 41),
  ('virtual_assistant', 'Assistant virtuel / admin', 'admin', 50),
  ('other', 'Autre métier', 'other', 99);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('mentalist', 'participants_count', 'Nombre de participants', 'number', NULL, true, ARRAY['50', '150', '300'], 'Nombre estimé de participants à l''événement.', 1),
  ('mentalist', 'event_type', 'Type d''événement', 'select', '["Soirée entreprise", "Mariage", "Anniversaire", "Séminaire", "Salon/Foire"]', true, ARRAY['Soirée entreprise', 'Mariage'], 'Nature de l''événement.', 2),
  ('mentalist', 'duration_hours', 'Durée de prestation', 'duration', NULL, true, ARRAY['1h30', '2h', '3h'], 'Durée totale de l''intervention.', 3),
  ('mentalist', 'setup_included', 'Installation incluse', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'L''installation du matériel est-elle comprise ?', 4),
  ('mentalist', 'travel_included', 'Déplacement inclus', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Les frais de déplacement sont-ils inclus ?', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('musician', 'set_duration', 'Durée du set', 'duration', NULL, true, ARRAY['2h', '3h', '4h'], 'Durée totale de la prestation musicale.', 1),
  ('musician', 'event_type', 'Type d''événement', 'select', '["Mariage", "Soirée privée", "Concert", "Bar/Restaurant", "Corporate"]', true, ARRAY['Mariage', 'Soirée privée'], 'Nature de l''événement.', 2),
  ('musician', 'sound_system', 'Sonorisation fournie', 'boolean', NULL, true, ARRAY['Oui', 'Non'], 'Le matériel son est-il fourni par le prestataire ?', 3),
  ('musician', 'musicians_count', 'Nombre de musiciens', 'number', NULL, false, ARRAY['1', '3', '5'], 'Nombre de musiciens sur scène.', 4),
  ('musician', 'repertoire', 'Style musical', 'text', NULL, false, ARRAY['Jazz', 'Pop/Rock', 'Musique orientale'], 'Genre ou répertoire principal.', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('event_agency', 'event_type', 'Type d''événement', 'select', '["Séminaire", "Soirée gala", "Teambuilding", "Lancement produit", "Conférence"]', true, ARRAY['Séminaire', 'Soirée gala'], 'Nature de l''événement à organiser.', 1),
  ('event_agency', 'guests_count', 'Nombre d''invités', 'number', NULL, true, ARRAY['50', '150', '500'], 'Jauge attendue.', 2),
  ('event_agency', 'services_included', 'Prestations incluses', 'text', NULL, true, ARRAY['Lieu + traiteur', 'Coordination jour J', 'Clé en main'], 'Étendue des services proposés.', 3),
  ('event_agency', 'venue_search', 'Recherche de lieu', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'La recherche de lieu est-elle incluse ?', 4),
  ('event_agency', 'day_coordination', 'Coordination jour J', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Présence le jour de l''événement ?', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('consultant', 'mission_scope', 'Périmètre de la mission', 'text', NULL, true, ARRAY['Audit RH', 'Optimisation process', 'Stratégie commerciale'], 'Description courte du périmètre d''intervention.', 1),
  ('consultant', 'days_count', 'Nombre de jours', 'number', NULL, true, ARRAY['5', '10', '20'], 'Volume estimé en jours de prestation.', 2),
  ('consultant', 'work_mode', 'Mode de travail', 'select', '["Sur site", "À distance", "Hybride"]', true, ARRAY['Hybride', 'À distance'], 'Lieu d''exécution de la mission.', 3),
  ('consultant', 'deliverables', 'Livrables attendus', 'text', NULL, false, ARRAY['Rapport d''audit', 'Plan d''action', 'Formation équipe'], 'Principaux livrables de la mission.', 4),
  ('consultant', 'team_size', 'Taille de l''équipe concernée', 'number', NULL, false, ARRAY['5', '15', '50'], 'Nombre de personnes impactées.', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('coach', 'session_count', 'Nombre de sessions', 'number', NULL, true, ARRAY['1', '5', '10'], 'Nombre total de sessions prévues.', 1),
  ('coach', 'session_duration', 'Durée par session', 'duration', NULL, true, ARRAY['1h', '2h', 'Demi-journée'], 'Durée de chaque session.', 2),
  ('coach', 'format', 'Format', 'select', '["Individuel", "Groupe", "Mixte"]', true, ARRAY['Individuel', 'Groupe'], 'Coaching individuel ou collectif.', 3),
  ('coach', 'participants_count', 'Nombre de participants', 'number', NULL, false, ARRAY['1', '8', '20'], 'Nombre de personnes formées/coachées.', 4),
  ('coach', 'topic', 'Thématique', 'text', NULL, false, ARRAY['Leadership', 'Gestion du stress', 'Prise de parole'], 'Sujet principal de l''accompagnement.', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('marketing', 'service_type', 'Type de prestation', 'select', '["SEO", "SEA/Ads", "Emailing", "Stratégie", "Growth hacking"]', true, ARRAY['SEO', 'SEA/Ads'], 'Nature de la prestation marketing.', 1),
  ('marketing', 'duration_months', 'Durée d''accompagnement', 'number', NULL, true, ARRAY['1', '3', '6'], 'Durée en mois de la mission.', 2),
  ('marketing', 'monthly_budget', 'Budget média mensuel', 'number', NULL, false, ARRAY['500', '2000', '10000'], 'Budget publicitaire mensuel (hors honoraires).', 3),
  ('marketing', 'reporting_frequency', 'Fréquence de reporting', 'select', '["Hebdomadaire", "Bi-mensuel", "Mensuel"]', false, ARRAY['Mensuel', 'Bi-mensuel'], 'Rythme des rapports de performance.', 4),
  ('marketing', 'kpis', 'KPIs suivis', 'text', NULL, false, ARRAY['Trafic, Leads', 'ROAS, CPA', 'MRR, Churn'], 'Indicateurs clés à suivre.', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('developer', 'project_type', 'Type de projet', 'select', '["Site vitrine", "Application web", "Application mobile", "API/Backend", "Refonte"]', true, ARRAY['Application web', 'Site vitrine'], 'Nature du développement.', 1),
  ('developer', 'estimated_days', 'Estimation en jours', 'number', NULL, true, ARRAY['5', '15', '40'], 'Volume estimé de travail.', 2),
  ('developer', 'tech_stack', 'Technologies', 'text', NULL, true, ARRAY['React, Node.js', 'Flutter', 'WordPress'], 'Stack technique utilisée.', 3),
  ('developer', 'maintenance_included', 'Maintenance incluse', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Une période de maintenance est-elle incluse ?', 4),
  ('developer', 'hosting_setup', 'Mise en prod incluse', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Le déploiement est-il compris ?', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('nocode', 'platform', 'Plateforme principale', 'select', '["Notion", "Airtable", "Make/Zapier", "Bubble", "Webflow"]', true, ARRAY['Make/Zapier', 'Notion'], 'Outil no-code principal utilisé.', 1),
  ('nocode', 'automations_count', 'Nombre d''automations', 'number', NULL, true, ARRAY['3', '10', '25'], 'Nombre de workflows/automations à créer.', 2),
  ('nocode', 'systems_connected', 'Systèmes à connecter', 'text', NULL, true, ARRAY['CRM + Email', 'Stripe + Notion', 'Google Sheets + Slack'], 'Outils/systèmes à intégrer.', 3),
  ('nocode', 'training_included', 'Formation incluse', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Une formation à l''utilisation est-elle prévue ?', 4),
  ('nocode', 'documentation', 'Documentation fournie', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Une documentation technique est-elle livrée ?', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('photographer', 'coverage_duration', 'Durée de couverture', 'duration', NULL, true, ARRAY['4h', '8h', 'Journée complète'], 'Temps de présence sur place.', 1),
  ('photographer', 'deliverables_count', 'Nombre de photos/vidéos livrées', 'number', NULL, true, ARRAY['50', '200', '500'], 'Nombre de fichiers retouchés/montés livrés.', 2),
  ('photographer', 'shooting_type', 'Type de shooting', 'select', '["Mariage", "Corporate", "Portrait", "Produit", "Événement"]', true, ARRAY['Mariage', 'Corporate'], 'Nature de la prestation photo/vidéo.', 3),
  ('photographer', 'delivery_delay', 'Délai de livraison', 'text', NULL, false, ARRAY['2 semaines', '1 mois', '48h'], 'Délai pour recevoir les fichiers finaux.', 4),
  ('photographer', 'raw_files_included', 'Fichiers RAW inclus', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Les fichiers bruts sont-ils fournis ?', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('designer', 'deliverable_type', 'Type de livrable', 'select', '["Maquettes UI", "Identité visuelle", "Print", "Illustrations", "Packaging"]', true, ARRAY['Maquettes UI', 'Identité visuelle'], 'Nature des livrables design.', 1),
  ('designer', 'screens_count', 'Nombre d''écrans/pages', 'number', NULL, true, ARRAY['5', '15', '30'], 'Volume de pages ou écrans à concevoir.', 2),
  ('designer', 'revisions_count', 'Nombre d''allers-retours', 'number', NULL, true, ARRAY['2', '3', '5'], 'Nombre de cycles de révision inclus.', 3),
  ('designer', 'source_files', 'Fichiers sources inclus', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Les fichiers sources (Figma, AI...) sont-ils fournis ?', 4),
  ('designer', 'brand_guidelines', 'Charte graphique existante', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Une charte graphique existe-t-elle déjà ?', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('copywriter', 'content_type', 'Type de contenu', 'select', '["Articles SEO", "Pages web", "Emails", "Scripts vidéo", "Livres blancs"]', true, ARRAY['Articles SEO', 'Pages web'], 'Nature des contenus à produire.', 1),
  ('copywriter', 'word_count', 'Volume en mots', 'number', NULL, true, ARRAY['1000', '5000', '20000'], 'Volume total estimé en mots.', 2),
  ('copywriter', 'pieces_count', 'Nombre de contenus', 'number', NULL, true, ARRAY['4', '10', '20'], 'Nombre d''articles/pages/emails.', 3),
  ('copywriter', 'seo_optimization', 'Optimisation SEO', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Les contenus doivent-ils être optimisés SEO ?', 4),
  ('copywriter', 'tone', 'Ton éditorial', 'text', NULL, false, ARRAY['Professionnel', 'Décontracté', 'Expert'], 'Style rédactionnel souhaité.', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('community_manager', 'platforms', 'Réseaux sociaux', 'text', NULL, true, ARRAY['Instagram, LinkedIn', 'TikTok, YouTube', 'Facebook, Twitter'], 'Plateformes à gérer.', 1),
  ('community_manager', 'posts_per_week', 'Publications par semaine', 'number', NULL, true, ARRAY['3', '7', '14'], 'Fréquence de publication hebdomadaire.', 2),
  ('community_manager', 'duration_months', 'Durée d''accompagnement', 'number', NULL, true, ARRAY['1', '3', '6'], 'Durée en mois de la mission.', 3),
  ('community_manager', 'content_creation', 'Création de visuels incluse', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Les visuels sont-ils créés par le CM ?', 4),
  ('community_manager', 'moderation', 'Modération incluse', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'La gestion des commentaires est-elle incluse ?', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('video_editor', 'video_type', 'Type de vidéo', 'select', '["Corporate", "Réseaux sociaux", "Publicité", "Motion graphics", "Aftermovie"]', true, ARRAY['Corporate', 'Réseaux sociaux'], 'Nature de la production vidéo.', 1),
  ('video_editor', 'final_duration', 'Durée finale', 'text', NULL, true, ARRAY['30s', '2min', '5min'], 'Durée de la vidéo montée.', 2),
  ('video_editor', 'videos_count', 'Nombre de vidéos', 'number', NULL, true, ARRAY['1', '5', '10'], 'Nombre de vidéos à produire.', 3),
  ('video_editor', 'subtitles', 'Sous-titres inclus', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Les sous-titres sont-ils ajoutés ?', 4),
  ('video_editor', 'music_licensed', 'Musique libre de droits incluse', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'La musique est-elle fournie/incluse ?', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('architect', 'project_type', 'Type de projet', 'select', '["Rénovation", "Construction neuve", "Aménagement intérieur", "Décoration", "Extension"]', true, ARRAY['Aménagement intérieur', 'Rénovation'], 'Nature du projet architectural.', 1),
  ('architect', 'surface_m2', 'Surface en m²', 'number', NULL, true, ARRAY['50', '120', '300'], 'Surface concernée par le projet.', 2),
  ('architect', 'mission_phase', 'Phase de mission', 'select', '["Esquisse", "APS/APD", "Projet complet", "Suivi chantier"]', true, ARRAY['Esquisse', 'Projet complet'], 'Étendue de la mission architecturale.', 3),
  ('architect', 'plans_3d', 'Rendus 3D inclus', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Des visuels 3D sont-ils produits ?', 4),
  ('architect', 'visits_count', 'Nombre de visites site', 'number', NULL, false, ARRAY['2', '5', '10'], 'Visites sur site prévues.', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('artisan', 'work_type', 'Type de travaux', 'select', '["Plomberie", "Électricité", "Menuiserie", "Peinture", "Maçonnerie", "Multi-corps"]', true, ARRAY['Peinture', 'Électricité'], 'Corps de métier concerné.', 1),
  ('artisan', 'surface_or_quantity', 'Surface / Quantité', 'text', NULL, true, ARRAY['50m²', '3 pièces', '1 salle de bain'], 'Étendue des travaux.', 2),
  ('artisan', 'duration_days', 'Durée estimée (jours)', 'number', NULL, true, ARRAY['2', '5', '15'], 'Nombre de jours de chantier.', 3),
  ('artisan', 'materials_included', 'Fournitures incluses', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Les matériaux sont-ils compris dans le devis ?', 4),
  ('artisan', 'cleanup_included', 'Nettoyage fin de chantier', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Le nettoyage est-il inclus ?', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('virtual_assistant', 'hours_per_month', 'Heures par mois', 'number', NULL, true, ARRAY['10', '20', '40'], 'Volume horaire mensuel.', 1),
  ('virtual_assistant', 'tasks_scope', 'Périmètre des tâches', 'text', NULL, true, ARRAY['Emails, agenda', 'Facturation, relances', 'Support client'], 'Types de tâches à effectuer.', 2),
  ('virtual_assistant', 'availability', 'Disponibilité', 'select', '["Heures bureau", "Flexible", "Temps réel"]', true, ARRAY['Heures bureau', 'Flexible'], 'Plages de disponibilité attendues.', 3),
  ('virtual_assistant', 'tools_used', 'Outils utilisés', 'text', NULL, false, ARRAY['Google Workspace', 'Notion + Slack', 'Microsoft 365'], 'Outils principaux à maîtriser.', 4),
  ('virtual_assistant', 'confidentiality', 'NDA requis', 'boolean', NULL, false, ARRAY['Oui', 'Non'], 'Un accord de confidentialité est-il nécessaire ?', 5);

-- from 050_job_profiles_seed.sql (job_profile_variables)
INSERT INTO job_profile_variables (profile_id, key, label, type, options, required_suggestion, examples, help, position) VALUES
  ('other', 'service_description', 'Description du service', 'text', NULL, true, ARRAY['Conseil personnalisé', 'Prestation sur mesure'], 'Décrivez brièvement votre prestation.', 1),
  ('other', 'duration_or_volume', 'Durée ou volume', 'text', NULL, true, ARRAY['5 jours', '10 heures', '1 mois'], 'Quantifiez votre intervention.', 2),
  ('other', 'deliverables', 'Livrables', 'text', NULL, true, ARRAY['Rapport final', 'Fichiers sources', 'Formation'], 'Ce que le client recevra.', 3),
  ('other', 'work_mode', 'Mode de travail', 'select', '["Sur site", "À distance", "Hybride"]', false, ARRAY['À distance', 'Hybride'], 'Lieu d''exécution de la prestation.', 4),
  ('other', 'custom_note', 'Note personnalisée', 'text', NULL, false, ARRAY['Conditions particulières', 'Prérequis client'], 'Informations complémentaires.', 5);

-- from 076_structure_templates.sql (structure_templates)
WITH inserted_template AS (
  INSERT INTO structure_templates (name, description, category, is_system)
  VALUES (
    'Proposition Commerciale',
    'Structure complète pour répondre à un appel d''offres ou présenter une offre',
    'commercial',
    true
  )
  RETURNING id
)
INSERT INTO structure_template_pages (template_id, title, sort_order, is_cover, content)
SELECT id, title, sort_order, is_cover, content::jsonb
FROM inserted_template,
(VALUES
  ('Couverture', 0, true, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1,"textAlign":"center"},"content":[{"type":"text","text":"[Titre de la proposition]"}]},{"type":"paragraph","attrs":{"textAlign":"center"},"content":[{"type":"text","text":"[Nom du client]"}]},{"type":"paragraph","attrs":{"textAlign":"center"},"content":[{"type":"text","text":"[Date]"}]}]}'),
  ('Contexte', 1, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Contexte et Objectifs"}]},{"type":"paragraph","content":[{"type":"text","text":"Décrivez le contexte du projet et les objectifs du client..."}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Enjeux identifiés"}]},{"type":"paragraph","content":[{"type":"text","text":"Listez les enjeux et défis à relever..."}]}]}'),
  ('Notre Solution', 2, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Notre Solution"}]},{"type":"paragraph","content":[{"type":"text","text":"Présentez votre approche et méthodologie..."}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Livrables"}]},{"type":"paragraph","content":[{"type":"text","text":"Détaillez les livrables prévus..."}]}]}'),
  ('Tarifs', 3, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Investissement"}]},{"type":"paragraph","content":[{"type":"text","text":"Présentez votre grille tarifaire..."}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Options"}]},{"type":"paragraph","content":[{"type":"text","text":"Listez les options disponibles..."}]}]}'),
  ('Prochaines Étapes', 4, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Prochaines Étapes"}]},{"type":"paragraph","content":[{"type":"text","text":"Décrivez le processus de validation et démarrage..."}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Conditions"}]},{"type":"paragraph","content":[{"type":"text","text":"Mentionnez les conditions générales..."}]}]}')
) AS pages(title, sort_order, is_cover, content);

-- from 076_structure_templates.sql (structure_templates)
WITH inserted_template AS (
  INSERT INTO structure_templates (name, description, category, is_system)
  VALUES (
    'Devis Détaillé',
    'Structure pour un devis technique avec périmètre, planning et budget',
    'quote',
    true
  )
  RETURNING id
)
INSERT INTO structure_template_pages (template_id, title, sort_order, is_cover, content)
SELECT id, title, sort_order, is_cover, content::jsonb
FROM inserted_template,
(VALUES
  ('Couverture', 0, true, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1,"textAlign":"center"},"content":[{"type":"text","text":"Devis"}]},{"type":"paragraph","attrs":{"textAlign":"center"},"content":[{"type":"text","text":"[Référence du devis]"}]},{"type":"paragraph","attrs":{"textAlign":"center"},"content":[{"type":"text","text":"[Client]"}]}]}'),
  ('Périmètre', 1, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Périmètre du Projet"}]},{"type":"paragraph","content":[{"type":"text","text":"Décrivez le périmètre inclus et exclu..."}]}]}'),
  ('Livrables', 2, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Livrables"}]},{"type":"paragraph","content":[{"type":"text","text":"Listez tous les livrables avec leur description..."}]}]}'),
  ('Planning', 3, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Planning Prévisionnel"}]},{"type":"paragraph","content":[{"type":"text","text":"Décrivez les phases et jalons du projet..."}]}]}'),
  ('Budget', 4, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Budget"}]},{"type":"paragraph","content":[{"type":"text","text":"Présentez le budget détaillé..."}]}]}')
) AS pages(title, sort_order, is_cover, content);

-- from 076_structure_templates.sql (structure_templates)
WITH inserted_template AS (
  INSERT INTO structure_templates (name, description, category, is_system)
  VALUES (
    'Présentation Agence',
    'Pour présenter votre agence, vos références et votre méthodologie',
    'agency',
    true
  )
  RETURNING id
)
INSERT INTO structure_template_pages (template_id, title, sort_order, is_cover, content)
SELECT id, title, sort_order, is_cover, content::jsonb
FROM inserted_template,
(VALUES
  ('Couverture', 0, true, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1,"textAlign":"center"},"content":[{"type":"text","text":"[Nom de l''agence]"}]},{"type":"paragraph","attrs":{"textAlign":"center"},"content":[{"type":"text","text":"Présentation"}]}]}'),
  ('À Propos', 1, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"À Propos de Nous"}]},{"type":"paragraph","content":[{"type":"text","text":"Présentez votre agence, votre histoire, vos valeurs..."}]}]}'),
  ('Nos Références', 2, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Nos Références"}]},{"type":"paragraph","content":[{"type":"text","text":"Présentez vos projets phares et clients..."}]}]}'),
  ('Méthodologie', 3, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Notre Méthodologie"}]},{"type":"paragraph","content":[{"type":"text","text":"Décrivez votre approche et processus de travail..."}]}]}'),
  ('Contact', 4, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Contactez-Nous"}]},{"type":"paragraph","content":[{"type":"text","text":"Coordonnées et formulaire de contact..."}]}]}')
) AS pages(title, sort_order, is_cover, content);

-- from 076_structure_templates.sql (structure_templates)
WITH inserted_template AS (
  INSERT INTO structure_templates (name, description, category, is_system)
  VALUES (
    'Projet Créatif',
    'Structure adaptée aux projets créatifs avec brief, moodboard et concept',
    'creative',
    true
  )
  RETURNING id
)
INSERT INTO structure_template_pages (template_id, title, sort_order, is_cover, content)
SELECT id, title, sort_order, is_cover, content::jsonb
FROM inserted_template,
(VALUES
  ('Couverture', 0, true, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1,"textAlign":"center"},"content":[{"type":"text","text":"[Titre du projet]"}]},{"type":"paragraph","attrs":{"textAlign":"center"},"content":[{"type":"text","text":"Direction Artistique"}]}]}'),
  ('Brief', 1, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Le Brief"}]},{"type":"paragraph","content":[{"type":"text","text":"Résumé du brief client et des contraintes..."}]}]}'),
  ('Moodboard', 2, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Moodboard"}]},{"type":"paragraph","content":[{"type":"text","text":"Insérez vos images d''inspiration et références visuelles..."}]}]}'),
  ('Concept', 3, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Concept Créatif"}]},{"type":"paragraph","content":[{"type":"text","text":"Présentez votre direction artistique et concept..."}]}]}'),
  ('Détails Techniques', 4, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Spécifications Techniques"}]},{"type":"paragraph","content":[{"type":"text","text":"Formats, dimensions, contraintes techniques..."}]}]}')
) AS pages(title, sort_order, is_cover, content);

-- from 076_structure_templates.sql (structure_templates)
WITH inserted_template AS (
  INSERT INTO structure_templates (name, description, category, is_system)
  VALUES (
    'Document Vierge',
    'Structure minimale pour partir de zéro',
    'general',
    true
  )
  RETURNING id
)
INSERT INTO structure_template_pages (template_id, title, sort_order, is_cover, content)
SELECT id, title, sort_order, is_cover, content::jsonb
FROM inserted_template,
(VALUES
  ('Couverture', 0, true, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1,"textAlign":"center"},"content":[{"type":"text","text":"[Titre du document]"}]},{"type":"paragraph","attrs":{"textAlign":"center"}}]}'),
  ('Page 1', 1, false, '{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"[Titre de la section]"}]},{"type":"paragraph","content":[{"type":"text","text":"Commencez à rédiger ici..."}]}]}')
) AS pages(title, sort_order, is_cover, content);

