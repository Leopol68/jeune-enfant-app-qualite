-- Edith choisit quelles fiches chaque crèche peut lire. Sans ligne ici, une fiche reste dans sa bibliothèque.
CREATE TABLE fiches_creches (
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  fiche_id TEXT NOT NULL,
  le TEXT NOT NULL,                -- jour de la transmission
  PRIMARY KEY (creche_id, fiche_id)
);
CREATE INDEX fiches_creches_fiche ON fiches_creches(fiche_id);
-- Avant cette version, toute fiche était visible partout : rien ne disparaît chez les équipes.
INSERT INTO fiches_creches SELECT k.id, c.id, substr(c.maj, 1, 10) FROM creches k, contenus c WHERE c.type = 'fiche';

-- Une personne responsable par stock, nommée par la direction. Un départ libère la place.
CREATE TABLE stock_responsables (
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  rayon TEXT NOT NULL CHECK (rayon IN ('repas', 'pharmacie', 'couches')),
  compte_id TEXT NOT NULL REFERENCES comptes(id) ON DELETE CASCADE,
  depuis TEXT NOT NULL,
  PRIMARY KEY (creche_id, rayon)
);

-- Pharmacie et couches : une liste d'articles, des quantités, une date limite facultative. Les repas restent dans « stock ».
CREATE TABLE articles (
  id TEXT PRIMARY KEY,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  rayon TEXT NOT NULL CHECK (rayon IN ('pharmacie', 'couches')),
  nom TEXT NOT NULL,
  minimum INTEGER NOT NULL DEFAULT 0,
  actif INTEGER NOT NULL DEFAULT 1,
  cree TEXT NOT NULL
);
CREATE INDEX articles_creche ON articles(creche_id, rayon);
CREATE TABLE articles_lots (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  quantite INTEGER NOT NULL CHECK (quantite >= 0),
  limite TEXT,                     -- date de péremption, si l'article en porte une
  cree TEXT NOT NULL
);
CREATE INDEX lots_article ON articles_lots(article_id);
CREATE TABLE articles_mouvements (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  quoi TEXT NOT NULL CHECK (quoi IN ('entree', 'utilise', 'jete', 'compte')), -- compte : écart constaté en comptant
  quantite INTEGER NOT NULL,       -- positive à l'entrée, négative à la sortie
  le TEXT NOT NULL,
  par TEXT NOT NULL
);
CREATE INDEX mouvements_article ON articles_mouvements(article_id, le);

-- Vérification signée de la pharmacie. « constat » garde l'état du jour, même si le stock change ensuite.
CREATE TABLE pharmacie_controles (
  id TEXT PRIMARY KEY,
  creche_id TEXT NOT NULL REFERENCES creches(id) ON DELETE CASCADE,
  le TEXT NOT NULL,
  par TEXT NOT NULL,
  constat TEXT NOT NULL,           -- JSON : regles, manques, perimes, note, referentiel
  cree TEXT NOT NULL
);
CREATE INDEX controles_creche ON pharmacie_controles(creche_id, le);

-- Réglages communs à toutes les crèches, modifiés par Edith (référentiel de la pharmacie).
CREATE TABLE reglages (cle TEXT PRIMARY KEY, json TEXT NOT NULL, maj TEXT NOT NULL);
