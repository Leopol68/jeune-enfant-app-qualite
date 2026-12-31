// Petits outils partagés par les modules de l'API.
export class Refus extends Error { constructor(statut, message) { super(message); this.statut = statut; } }
export const refuser = (statut, message) => { throw new Refus(statut, message); };
export const introuvable = () => refuser(404, 'Introuvable');

export const maintenant = () => new Date().toISOString();
export const aujourdhui = () => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date());
export const uid = () => crypto.randomUUID();
export const texte = (v, max, nom) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) refuser(400, `${nom} manquant`);
  if (s.length > max) refuser(400, `${nom} trop long`);
  return s;
};
export const date = (v, nom) => (/^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v) ? v : refuser(400, `${nom} invalide`));
export const parmi = (v, liste, nom) => (liste.includes(v) ? v : refuser(400, `${nom} invalide`));
export const lire = (s, defaut) => { try { return JSON.parse(s); } catch { return defaut; } };
