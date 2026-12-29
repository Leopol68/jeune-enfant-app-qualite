// Les identifiants sont enregistrés dans les audits : ne pas les réattribuer.

// Protocoles exigés par la réglementation (art. R2324-30 du code de la santé publique), hors hygiène,
// qui est détaillée dans la liste suivante. La mise en sûreté est obligatoire mais ne s'annexe pas au règlement.
const REGLEMENTAIRES = [
  { id: 'R01', titre: 'Situations d’urgence et recours aux secours' },
  { id: 'R02', titre: 'Soins spécifiques et administration des médicaments' },
  { id: 'R03', titre: 'Suspicion de maltraitance ou situation de danger' },
  { id: 'R04', titre: 'Sécurité lors des sorties' },
  { id: 'R05', titre: 'Mise en sûreté (risque d’attentat)' },
];

// Thèmes du Plan de Maîtrise Sanitaire : un quiz par thème.
export const PROTOCOLES_HYGIENE = [
  { id: 'P01', titre: 'Hygiène des professionnels et hygiène des mains' },
  { id: 'P02', titre: 'Manipulation, préparation et conservation des denrées alimentaires' },
  { id: 'P03', titre: 'Réception et conservation du lait maternel' },
  { id: 'P04', titre: 'Préparation des biberons' },
  { id: 'P05', titre: 'Stockage et préparation des boîtes de lait infantile' },
  { id: 'P06', titre: 'Stockage et utilisation de l’eau pour les biberons' },
  { id: 'P07', titre: 'Panier-repas' },
  { id: 'P08', titre: 'Ateliers culinaires avec les enfants' },
  { id: 'P09', titre: 'Préparations apportées par les parents' },
  { id: 'P10', titre: 'Nettoyage et entretien des tétines' },
  { id: 'P11', titre: 'Nettoyage des biberons' },
  { id: 'P12', titre: 'Nettoyage des locaux' },
  { id: 'P13', titre: 'Entretien des locaux et des surfaces' },
  { id: 'P14', titre: 'Nettoyage des jouets' },
  { id: 'P15', titre: 'Mesures d’hygiène renforcées en période d’épidémie' },
  { id: 'P16', titre: 'Hygiène et entretien du linge' },
  { id: 'P17', titre: 'Gestion des déchets' },
  { id: 'P18', titre: 'Lutte contre les nuisibles' },
  { id: 'P19', titre: 'Gestion de l’eau et de l’air' },
  { id: 'P20', titre: 'Température des locaux' },
  { id: 'P21', titre: 'Procédures de surveillance et d’amélioration' },
];

export const GROUPES = [
  { titre: 'Sécurité, santé et protection de l’enfant', protocoles: REGLEMENTAIRES },
  { titre: 'Hygiène et maîtrise sanitaire', protocoles: PROTOCOLES_HYGIENE },
];
const PROTOCOLES = GROUPES.flatMap((g) => g.protocoles);

export const STATUTS = [
  { v: 'applique', label: 'Appliqué' },
  { v: 'connu', label: 'Connu' },
  { v: 'non_connu', label: 'Non connu' },
];

export function protocolesProgress(audit) {
  const rep = audit.protocoles || {};
  const parStatut = Object.fromEntries(STATUTS.map((s) => [s.v, PROTOCOLES.filter((p) => rep[p.id] === s.v).length]));
  return { done: Object.values(parStatut).reduce((a, b) => a + b, 0), total: PROTOCOLES.length, parStatut };
}
