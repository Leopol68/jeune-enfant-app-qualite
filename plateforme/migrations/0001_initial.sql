-- Une ligne par crèche cliente.
CREATE TABLE creches (
  id TEXT PRIMARY KEY,
  nom TEXT NOT NULL,
  ville TEXT NOT NULL DEFAULT '',
  mascotte TEXT NOT NULL,          -- JSON : espece, nom, couleur, accessoire
  actif INTEGER NOT NULL DEFAULT 1,
  lectures_mois INTEGER NOT NULL DEFAULT 100, -- limite de lectures photo par l'IA
  fin TEXT,                        -- dernier jour de location (AAAA-MM-JJ) ou NULL
  acces_revus TEXT,                -- dernière vérification de la liste des accès par la direction
  cree TEXT NOT NULL
);

-- Un admin n'appartient à aucune crèche ; tous les autres comptes appartiennent à une seule.
CREATE TABLE comptes (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('admin', 'direction', 'equipe')),
  creche_id TEXT REFERENCES creches(id) ON DELETE CASCADE,
  prenom TEXT NOT NULL,
  email TEXT UNIQUE,
  secret TEXT,                     -- admins : mot de passe dérivé (PBKDF2)
  code_empreinte TEXT UNIQUE,      -- équipes : empreinte du code personnel, jamais le code
  totp TEXT,                       -- admins : clé de l'application de codes temporaires (doit rester lisible par le serveur)
  totp_actif INTEGER NOT NULL DEFAULT 0,
  totp_pas INTEGER NOT NULL DEFAULT 0, -- dernier code accepté : un code ne sert qu'une fois
  secours TEXT,                    -- JSON : empreintes des codes de secours restants
  pin TEXT,                        -- code secret à 4 chiffres choisi par la personne (PBKDF2), inconnu de la direction
  actif INTEGER NOT NULL DEFAULT 1,
  vu TEXT,
  cree TEXT NOT NULL,
  CHECK ((role = 'admin') = (creche_id IS NULL))
);
CREATE INDEX comptes_creche ON comptes(creche_id);

CREATE TABLE sessions (
  empreinte TEXT PRIMARY KEY,      -- empreinte du jeton : une fuite de la base ne donne pas accès
  compte_id TEXT NOT NULL REFERENCES comptes(id) ON DELETE CASCADE,
  expire INTEGER NOT NULL,
  partage INTEGER NOT NULL DEFAULT 0 -- tablette de la crèche : session courte, prolongée par l'usage
);
CREATE INDEX sessions_compte ON sessions(compte_id);

CREATE TABLE essais (cle TEXT PRIMARY KEY, nombre INTEGER NOT NULL, jusqua INTEGER NOT NULL);

-- Parcours et quiz importés par l'admin (jamais dans le dépôt public).
CREATE TABLE contenus (
  type TEXT NOT NULL CHECK (type IN ('parcours', 'quiz', 'fiche')),
  id TEXT NOT NULL,
  ordre INTEGER NOT NULL DEFAULT 0,
  titre TEXT NOT NULL,
  json TEXT NOT NULL,
  maj TEXT NOT NULL,
  PRIMARY KEY (type, id)
);

CREATE TABLE programmes (
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  parcours_id TEXT NOT NULL,
  debut TEXT NOT NULL,
  objectifs TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (creche_id, parcours_id)
);

-- Avancement personnel : visible par la personne seule. Direction et admin ne voient que des totaux.
CREATE TABLE avancement (
  compte_id TEXT NOT NULL REFERENCES comptes(id) ON DELETE CASCADE,
  cle TEXT NOT NULL,
  etat TEXT NOT NULL,
  PRIMARY KEY (compte_id, cle)
);

-- Auto-évaluation anonyme : la réponse ne porte ni compte, ni date. Une table à part évite les doublons.
CREATE TABLE autoeval (
  id TEXT PRIMARY KEY,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  parcours_id TEXT NOT NULL,
  moment TEXT NOT NULL CHECK (moment IN ('debut', 'fin')),
  reponses TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX autoeval_creche ON autoeval(creche_id, parcours_id);
CREATE TABLE autoeval_faite (
  compte_id TEXT NOT NULL REFERENCES comptes(id) ON DELETE CASCADE,
  parcours_id TEXT NOT NULL,
  moment TEXT NOT NULL,
  PRIMARY KEY (compte_id, parcours_id, moment)
) WITHOUT ROWID;

-- Observations de terrain notées par l'admin (niveaux 1 à 4).
CREATE TABLE observations (
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  parcours_id TEXT NOT NULL,
  moment TEXT NOT NULL CHECK (moment IN ('debut', 'fin')),
  critere TEXT NOT NULL,
  niveau INTEGER NOT NULL CHECK (niveau BETWEEN 1 AND 4),
  PRIMARY KEY (creche_id, parcours_id, moment, critere)
);

-- Réception et stocks. Un produit sorti reste dans l'historique : c'est la traçabilité des lots.
CREATE TABLE stock (
  id TEXT PRIMARY KEY,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  produit TEXT NOT NULL,
  marque TEXT NOT NULL DEFAULT '',
  fournisseur TEXT NOT NULL DEFAULT '',
  lot TEXT NOT NULL DEFAULT '',
  type_date TEXT NOT NULL CHECK (type_date IN ('DLC', 'DDM')),
  limite TEXT NOT NULL,            -- date imprimée sur l'étiquette
  ouvert_le TEXT,
  limite_ouvert TEXT,              -- date à respecter après ouverture
  quantite INTEGER NOT NULL CHECK (quantite >= 0),
  emplacement TEXT NOT NULL CHECK (emplacement IN ('frigo', 'congelateur', 'reserve')),
  temperature REAL,
  recu_le TEXT NOT NULL,
  recu_par TEXT NOT NULL
);
CREATE INDEX stock_creche ON stock(creche_id, quantite);
CREATE TABLE stock_sorties (
  id TEXT PRIMARY KEY,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  stock_id TEXT NOT NULL REFERENCES stock(id) ON DELETE CASCADE,
  quantite INTEGER NOT NULL,
  motif TEXT NOT NULL CHECK (motif IN ('utilise', 'jete')),
  le TEXT NOT NULL,
  par TEXT NOT NULL
);
CREATE INDEX sorties_creche ON stock_sorties(creche_id, le);
CREATE TABLE stock_seuils (
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  produit TEXT NOT NULL COLLATE NOCASE,
  minimum INTEGER NOT NULL,
  PRIMARY KEY (creche_id, produit)
);

-- Nettoyage et désinfection.
CREATE TABLE taches (
  id TEXT PRIMARY KEY,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  zone TEXT NOT NULL,
  nom TEXT NOT NULL,
  consigne TEXT NOT NULL DEFAULT '',
  releve TEXT NOT NULL DEFAULT '', -- ce qu'il faut noter en signant, ex. « Température (°C) »
  frequence TEXT NOT NULL CHECK (frequence IN ('jour', 'semaine', 'mois')),
  fois INTEGER NOT NULL DEFAULT 1 CHECK (fois BETWEEN 1 AND 8),
  actif INTEGER NOT NULL DEFAULT 1,
  cree TEXT NOT NULL
);
CREATE INDEX taches_creche ON taches(creche_id);
CREATE TABLE passages (
  id TEXT PRIMARY KEY,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  tache_id TEXT NOT NULL REFERENCES taches(id) ON DELETE CASCADE,
  jour TEXT NOT NULL,
  le TEXT NOT NULL,
  par TEXT NOT NULL,
  compte_id TEXT,                  -- sert seulement à annuler sa propre signature le jour même
  remarque TEXT NOT NULL DEFAULT ''
);
CREATE INDEX passages_creche ON passages(creche_id, jour);

-- Compteur des lectures photo (l'IA est facturée à l'usage).
CREATE TABLE lectures (
  compte_id TEXT NOT NULL,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  jour TEXT NOT NULL,
  nombre INTEGER NOT NULL,
  PRIMARY KEY (compte_id, jour)
);
CREATE INDEX lectures_creche ON lectures(creche_id, jour);

-- Questions de l'équipe à sa consultante, pour sa prochaine visite.
CREATE TABLE questions (
  id TEXT PRIMARY KEY,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  compte_id TEXT,
  prenom TEXT NOT NULL,
  texte TEXT NOT NULL,
  le TEXT NOT NULL,
  reponse TEXT,
  repondu_le TEXT
);
CREATE INDEX questions_creche ON questions(creche_id, le);

-- Ce que chaque professionnelle dit connaître des protocoles. Seuls les totaux d'équipe remontent.
CREATE TABLE protocoles (
  compte_id TEXT NOT NULL REFERENCES comptes(id) ON DELETE CASCADE,
  protocole TEXT NOT NULL,
  statut TEXT NOT NULL CHECK (statut IN ('applique', 'connu', 'non_connu')),
  maj TEXT NOT NULL,
  PRIMARY KEY (compte_id, protocole)
);
