-- ============================================================================
-- Données de démonstration FICTIVES : base locale uniquement.
--   npm run db:seed:demo   (refuse toute base qui n'est pas sur localhost)
-- Rattache les données au premier compte existant : connectez-vous une fois
-- à l'app locale avant de lancer ce script. Rejouable sans doublons.
-- ============================================================================
DO $$
DECLARE
  uid uuid;
  c_hotel uuid := 'd0000000-0000-4000-8000-000000000001';
  c_ecole uuid := 'd0000000-0000-4000-8000-000000000002';
  c_part  uuid := 'd0000000-0000-4000-8000-000000000003';
  k_nadia uuid := 'd0000000-0000-4000-8000-000000000011';
  k_youssef uuid := 'd0000000-0000-4000-8000-000000000012';
  d_gala uuid := 'd0000000-0000-4000-8000-000000000021';
  d_atelier uuid := 'd0000000-0000-4000-8000-000000000022';
  m_conf uuid := 'd0000000-0000-4000-8000-000000000031';
  q1 uuid := 'd0000000-0000-4000-8000-000000000041';
  i1 uuid := 'd0000000-0000-4000-8000-000000000051';
BEGIN
  SELECT id INTO uid FROM auth.users ORDER BY created_at LIMIT 1;
  IF uid IS NULL THEN
    RAISE NOTICE 'Aucun utilisateur : connectez-vous une fois à l''app locale puis relancez.';
    RETURN;
  END IF;

  INSERT INTO companies (user_id, display_name, email, default_currency, default_tax_rate)
  SELECT uid, 'Société Démo SARL', 'contact@demo.test', 'MAD', 20
  WHERE NOT EXISTS (SELECT 1 FROM companies WHERE user_id = uid);

  INSERT INTO clients (id, user_id, type, nom, email, telephone, adresse) VALUES
    (c_hotel, uid, 'entreprise', 'Hôtel Atlas Démo', 'evenements@atlas-demo.test', '+212 5 22 00 00 01', '10 boulevard Fictif, Casablanca'),
    (c_ecole, uid, 'entreprise', 'École Supérieure Démo', 'direction@ecole-demo.test', '+212 5 37 00 00 02', '5 avenue Imaginaire, Rabat'),
    (c_part,  uid, 'particulier', 'Amina Exemple', 'amina@exemple.test', '+212 6 00 00 00 03', NULL)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO contacts (id, user_id, nom, prenom, email, civilite) VALUES
    (k_nadia, uid, 'Benali', 'Nadia', 'nadia@atlas-demo.test', 'Mme'),
    (k_youssef, uid, 'Alami', 'Youssef', 'youssef@ecole-demo.test', 'M.')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO client_contacts (client_id, contact_id, role, is_primary, handles_billing)
  SELECT c_hotel, k_nadia, 'Responsable événements', true, true
  WHERE NOT EXISTS (SELECT 1 FROM client_contacts WHERE contact_id = k_nadia);
  INSERT INTO client_contacts (client_id, contact_id, role, is_primary)
  SELECT c_ecole, k_youssef, 'Directeur', true
  WHERE NOT EXISTS (SELECT 1 FROM client_contacts WHERE contact_id = k_youssef);

  INSERT INTO deals (id, user_id, client_id, title, status, estimated_amount, currency) VALUES
    (d_gala, uid, c_hotel, 'Spectacle de mentalisme : gala de fin d''année', 'sent', 45000, 'MAD'),
    (d_atelier, uid, c_ecole, 'Atelier communication et influence', 'new', 18000, 'MAD')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO missions (id, user_id, client_id, title, status, estimated_amount) VALUES
    (m_conf, uid, c_part, 'Conférence privée : lecture du langage non verbal', 'in_progress', 12000)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO quotes (id, user_id, client_id, deal_id, numero, date_emission, date_validite, status, devise, total_ht, total_tva, total_ttc)
  VALUES (q1, uid, c_hotel, d_gala, 'DEMO-DV001', CURRENT_DATE - 5, CURRENT_DATE + 25, 'envoye', 'MAD', 37500, 7500, 45000)
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO quote_line_items (quote_id, description, quantite, prix_unitaire, tva_rate, montant_ht, montant_tva, montant_ttc, ordre)
  SELECT q1, 'Spectacle de mentalisme (60 min)', 1, 30000, 20, 30000, 6000, 36000, 0
  WHERE NOT EXISTS (SELECT 1 FROM quote_line_items WHERE quote_id = q1);
  INSERT INTO quote_line_items (quote_id, description, quantite, prix_unitaire, tva_rate, montant_ht, montant_tva, montant_ttc, ordre)
  SELECT q1, 'Déplacement et régie', 1, 7500, 20, 7500, 1500, 9000, 1
  WHERE NOT EXISTS (SELECT 1 FROM quote_line_items WHERE quote_id = q1 AND ordre = 1);

  INSERT INTO invoices (id, user_id, client_id, mission_id, numero, date_emission, date_echeance, status, devise, total_ht, total_tva, total_ttc)
  VALUES (i1, uid, c_part, m_conf, 'DEMO-FA001', CURRENT_DATE - 2, CURRENT_DATE + 28, 'envoyee', 'MAD', 10000, 2000, 12000)
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO invoice_line_items (invoice_id, description, quantite, prix_unitaire, tva_rate, montant_ht, montant_tva, montant_ttc, ordre)
  SELECT i1, 'Conférence privée (2 h)', 1, 10000, 20, 10000, 2000, 12000, 0
  WHERE NOT EXISTS (SELECT 1 FROM invoice_line_items WHERE invoice_id = i1);

  RAISE NOTICE 'Données de démonstration chargées pour %', uid;
END $$;
