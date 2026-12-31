// Référentiel de départ de la pharmacie. Edith peut le remplacer depuis « Contenus » : sa version prime alors sur celle-ci.
// Aucun référentiel « pharmacie » de la PMI du Haut-Rhin destiné aux crèches n'a été trouvé en ligne (recherche du 31/12/2026).
// Le contenu ci-dessous résume la page 10 d'un guide publié sur alsace.eu, écrit pour les assistants maternels. Ne jamais le présenter comme une règle pour les crèches.
export const REFERENTIEL = {
  titre: 'Trousse de premiers secours',
  source: 'D’après le « Guide de la santé de l’enfant accueilli par un assistant maternel », version septembre 2024, page 10, publié sur alsace.eu. Ce guide n’est pas écrit pour les crèches. Quantités et rythme de vérification à fixer avec le référent santé.',
  valide: false,
  mois: 1,
  regles: [
    'La trousse est hors de portée et hors de vue des enfants',
    'Les adultes peuvent la prendre à tout moment, et l’emporter',
    'Elle ne contient aucun médicament',
    'Les trousses d’urgence des enfants qui ont un PAI sont rangées au même endroit, avec les consignes d’urgence',
    'Le matériel est propre et complet',
  ],
  articles: [
    ['Thermomètre médical et protections', 1], ['Poche de froid instantané ou poche à glace', 1], ['Pince à épiler', 1], ['Paire de ciseaux', 1],
    ['Compresses stériles', 10], ['Sparadrap ou pansements de plusieurs tailles', 1], ['Bande de gaze', 1], ['Sérum physiologique en dosettes', 10],
    ['Savon liquide neutre', 1], ['Gel hydroalcoolique', 1], ['Boîte de gants jetables', 1], ['Couverture de survie', 1],
  ].map(([nom, minimum]) => ({ nom, minimum })),
};
// Point de départ pour le change, à adapter aux tailles des enfants accueillis. Compté en paquets.
export const CHANGE = ['Couches taille 2', 'Couches taille 3', 'Couches taille 4', 'Couches taille 5', 'Couches taille 6', 'Protections pour le plan de change', 'Savon surgras sans parfum'].map((nom) => ({ nom, minimum: 2 }));
