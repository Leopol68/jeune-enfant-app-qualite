-- Le résumé d'un audit, transmis par l'outil d'audit : notes par axe et points forts, sans photo ni commentaire.
CREATE TABLE evaluations (
  id TEXT PRIMARY KEY,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  audit_id TEXT NOT NULL,
  le TEXT NOT NULL,                -- jour de la visite
  resume TEXT NOT NULL,            -- JSON : moyenne, axes, forts, criteres
  UNIQUE (creche_id, audit_id)
);

-- Plan d'actions suivi : quand une action est faite, la direction ou l'accompagnante en font le point avec l'équipe (statut « verifiee » : c'est en place).
CREATE TABLE actions (
  id TEXT PRIMARY KEY,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  ref TEXT,                        -- point de départ, ex. « audit:<audit>:<critère> » : évite les doublons
  origine TEXT NOT NULL CHECK (origine IN ('audit', 'familles', 'edith', 'direction')),
  source TEXT NOT NULL DEFAULT '', -- ex. « Audit du 12/12/2026, noté 2 sur 4 »
  constat TEXT NOT NULL DEFAULT '',
  titre TEXT NOT NULL,
  responsable TEXT NOT NULL DEFAULT '', -- prénom, « * » pour toute l'équipe, vide si à confier
  echeance TEXT NOT NULL,
  ressource TEXT NOT NULL DEFAULT '',   -- pour se former : quiz:<id>, fiche:<id> ou protocole:<id>
  statut TEXT NOT NULL DEFAULT 'a_faire' CHECK (statut IN ('a_faire', 'faite', 'verifiee')),
  cree TEXT NOT NULL,
  UNIQUE (creche_id, ref)
);
CREATE INDEX actions_creche ON actions(creche_id, statut);
CREATE TABLE actions_journal (
  id TEXT PRIMARY KEY,
  action_id TEXT NOT NULL REFERENCES actions(id) ON DELETE CASCADE,
  le TEXT NOT NULL,
  par TEXT NOT NULL,
  quoi TEXT NOT NULL CHECK (quoi IN ('creee', 'changee', 'faite', 'rouverte', 'verifiee', 'a_reprendre')),
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX journal_action ON actions_journal(action_id, le);

-- Avis des familles. Une réponse ne porte ni nom, ni date, ni adresse.
CREATE TABLE consultations (
  id TEXT PRIMARY KEY,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  jeton TEXT NOT NULL UNIQUE,      -- lien public à afficher dans la crèche
  familles INTEGER,                -- nombre de familles invitées, pour le taux de réponse
  debut TEXT NOT NULL,
  fin TEXT NOT NULL,               -- dernier jour pour répondre
  fermee INTEGER NOT NULL DEFAULT 0, -- fermée avant la date prévue
  cree TEXT NOT NULL
);
CREATE INDEX consultations_creche ON consultations(creche_id, cree);
CREATE TABLE avis (
  id TEXT PRIMARY KEY,
  consultation_id TEXT NOT NULL REFERENCES consultations(id) ON DELETE CASCADE,
  reponses TEXT NOT NULL,
  aime TEXT NOT NULL DEFAULT '',
  change TEXT NOT NULL DEFAULT ''
) WITHOUT ROWID;
CREATE INDEX avis_consultation ON avis(consultation_id);

-- Version en vigueur de chaque protocole dans la crèche, et qui atteste l'avoir lue. Contrairement à « je connais », l'attestation est nominative.
CREATE TABLE protocoles_versions (
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  protocole TEXT NOT NULL,
  version TEXT NOT NULL,           -- date de la version
  lieu TEXT NOT NULL DEFAULT '',   -- où lire le document
  texte TEXT NOT NULL DEFAULT '',
  revoir TEXT NOT NULL,            -- à relire avant cette date
  PRIMARY KEY (creche_id, protocole)
);
CREATE TABLE attestations (
  id TEXT PRIMARY KEY,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  protocole TEXT NOT NULL,
  version TEXT NOT NULL,
  compte_id TEXT REFERENCES comptes(id) ON DELETE SET NULL,
  prenom TEXT NOT NULL,            -- reste après un départ
  le TEXT NOT NULL,
  UNIQUE (compte_id, protocole, version)
);
CREATE INDEX attestations_creche ON attestations(creche_id, protocole);

-- Échéances qui reviennent (extincteurs, exercices, documents à relire).
CREATE TABLE echeances (
  id TEXT PRIMARY KEY,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  nom TEXT NOT NULL,
  mois INTEGER NOT NULL CHECK (mois BETWEEN 1 AND 60),
  prochaine TEXT NOT NULL,
  actif INTEGER NOT NULL DEFAULT 1,
  cree TEXT NOT NULL
);
CREATE INDEX echeances_creche ON echeances(creche_id);
CREATE TABLE echeances_faites (
  id TEXT PRIMARY KEY,
  echeance_id TEXT NOT NULL REFERENCES echeances(id) ON DELETE CASCADE,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  le TEXT NOT NULL,
  par TEXT NOT NULL,
  preuve TEXT NOT NULL DEFAULT ''  -- n° de rapport, classeur…
);
CREATE INDEX faites_creche ON echeances_faites(creche_id, le);

-- Projet d'évaluation : ce que la crèche écrit elle-même. Le reste se remplit avec ses données. Une version adoptée est figée.
CREATE TABLE projets (
  creche_id TEXT PRIMARY KEY REFERENCES creches(id) ON DELETE CASCADE,
  json TEXT NOT NULL,
  maj TEXT NOT NULL
);
CREATE TABLE projets_versions (
  id TEXT PRIMARY KEY,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  adopte_le TEXT NOT NULL,
  par TEXT NOT NULL,
  contenu TEXT NOT NULL,
  cree TEXT NOT NULL
);
CREATE INDEX versions_creche ON projets_versions(creche_id, adopte_le);
