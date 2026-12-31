// Contenu fictif : les vrais parcours et quiz ne sont pas dans le dépôt public.
export const parcours = { format: 'parcours-eaje', version: 1, parcours: {
  id: 'test', titre: 'Parcours test', semaines: 3,
  criteres: [{ id: 'c1', libelle: 'Critère un', repere: 'Repère', question: 'Question un ?' }, { id: 'c2', libelle: 'Critère deux', repere: '', question: 'Question deux ?' }],
  seances: [{ semaine: 2, titre: 'Séance test', situation: 'Une situation.', reactions: [{ texte: 'Choix A', retour: 'Retour A' }, { texte: 'Choix B', retour: 'Retour B' }], echanges: ['Pourquoi ?'], retenir: 'À retenir.', geste: 'Un geste.' }],
} };
export const quiz = { format: 'quiz-eaje', version: 1, quiz: [{ id: 'P01', titre: 'Quiz test', questions: [{ question: 'Un ?', choix: ['Oui', 'Non'], reponse: 0, precision: 'Parce que.' }, { question: 'Deux ?', choix: ['A', 'B'], reponse: 1, precision: '' }] }] };
export const castor = { espece: 'castor', nom: 'Gaston', couleur: '#9a5b34', accessoire: 'foulard', teinte: '#ec7f37' };
