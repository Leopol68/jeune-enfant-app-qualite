// Passage de relais vers l'espace de la crèche : les points à travailler y deviennent des actions suivies.
import { avancement, moyenne, niveau, parAxe, pointsForts, priorites } from './notes.js';
import { toast } from './util.js';

const CLE = 'audits-a-suivre'; // lu par plateforme/public/js/actions.js, sur le même appareil

/** L'adresse de l'espace d'Edith, seulement quand l'outil est servi avec la plateforme. */
export const espace = () => document.querySelector('a.espace')?.href ?? null;

export function resumer(audit, structure) {
  const moment = (id) => structure.moments.find((m) => m.id === id)?.titre ?? '';
  return { audit: audit.id, crecheId: audit.crecheId, creche: audit.creche, date: audit.date, moyenne: moyenne(audit), criteres: avancement(audit).fait,
    axes: parAxe(audit, structure.axes).filter((x) => x.moyenne != null).map((x) => ({ titre: x.axe.titre, moyenne: x.moyenne })), forts: pointsForts(audit).map((c) => c.libelle).slice(0, 30),
    points: priorites(audit).slice(0, 60).map((c) => ({ critere: c.id, libelle: c.libelle, moment: moment(c.moment), niveau: niveau(audit, c), commentaire: (audit.reponses[c.id].commentaire || '').trim().slice(0, 600) })) };
}
export function envoyerAuPlan(audit, structure) {
  let l = [];
  try { l = JSON.parse(localStorage.getItem(CLE)) ?? []; } catch { /* rien en attente */ }
  try { localStorage.setItem(CLE, JSON.stringify([...(Array.isArray(l) ? l : []).filter((x) => x?.audit !== audit.id), resumer(audit, structure)])); } catch { alert('L’appareil manque de place. Libérez de l’espace, puis recommencez.'); return; }
  if (!navigator.onLine) { toast('C’est prêt. Ouvrez l’espace d’Edith dès que vous avez du réseau.'); return; }
  const adresse = new URL(espace());
  adresse.hash = audit.crecheId ? `creche.${audit.crecheId}.actions` : 'creches';
  location.href = adresse.href;
}
