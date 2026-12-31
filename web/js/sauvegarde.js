// Une seule sauvegarde : tous les audits, leurs photos, la grille et l'identité du rapport.
import { db, loadSettings } from './db.js';
import { blobToDataURL, dataURLToBlob } from './photos.js';
import { pluriel, shareOrDownload, toast } from './util.js';
import { loadStructure } from './grille.js';

const FORMAT = 'audits-eaje';

export async function sauvegarder() {
  const { consultante, structure, logo } = await loadSettings();
  const entete = { format: FORMAT, version: 2, date: new Date().toISOString(), grille: await db.getSetting('grille') ?? null, dernierNumero: await db.getSetting('dernierNumero') ?? 0, reglages: { consultante, structure, logo } };
  const morceaux = [JSON.stringify(entete).slice(0, -1), ',"audits":[']; // audit par audit, pour ménager la mémoire de l'iPad
  for (const [i, audit] of (await db.listAudits()).entries()) {
    const photos = await Promise.all((await db.photosOf(audit.id)).map(async ({ blob, ...p }) => ({ ...p, image: await blobToDataURL(blob) })));
    morceaux.push(i ? ',' : '', JSON.stringify({ audit, photos }));
  }
  morceaux.push(']}');
  const r = await shareOrDownload(`audits-eaje-${entete.date.slice(0, 10)}.json`, new Blob(morceaux, { type: 'application/json' }));
  if (r === 'aborted') return false;
  await db.setSetting('derniereSauvegarde', entete.date);
  toast('Sauvegarde prête');
  return true;
}

export async function restaurer(fichier) {
  let d;
  try { d = JSON.parse(await fichier.text()); } catch { /* fichier illisible */ }
  await valider(d);
  const connus = new Set((await db.listAudits()).map((a) => a.id)), remplaces = d.audits.filter((x) => connus.has(x.audit.id)).length;
  if (!confirm(`Restaurer ${pluriel(d.audits.length, 'audit')} ? ${remplaces ? `${pluriel(remplaces, 'audit déjà présent sera remplacé', 'audits déjà présents seront remplacés')}. ` : ''}Votre grille et l’identité du rapport seront remplacées par celles du fichier.`)) return false;
  for (const { audit, photos } of d.audits) {
    const prets = await Promise.all(photos.map(async ({ image, ...p }) => ({ ...p, auditId: audit.id, blob: await dataURLToBlob(image) })));
    await db.restaurer(audit, prets);
  }
  await db.setSetting('grille', d.grille ?? undefined);
  await db.setSetting('dernierNumero', Math.max(d.dernierNumero || 0, await db.getSetting('dernierNumero') || 0));
  for (const k of ['consultante', 'structure', 'logo']) await db.setSetting(k, d.reglages?.[k] || '');
  toast('Sauvegarde restaurée');
  return true;
}

async function valider(d) {
  const { axes, moments } = await loadStructure();
  const connu = (liste, id) => liste.some((x) => x.id === id);
  const criteres = (l, libre) => Array.isArray(l) && l.every((c) => /^\d+$/.test(c?.id) && typeof c.libelle === 'string' && typeof c.repere === 'string' && ((libre && c.axe === '') || connu(axes, c.axe)) && ((libre && c.moment === '') || connu(moments, c.moment)));
  const objet = (o) => o && typeof o === 'object' && !Array.isArray(o);
  const image = (s) => typeof s === 'string' && /^data:image\/(jpeg|png);base64,/.test(s);
  const ok = d?.format === FORMAT && Array.isArray(d.audits) && (d.grille == null || criteres(d.grille, true)) && (!d.reglages?.logo || image(d.reglages.logo))
    && d.audits.every((x) => typeof x?.audit?.id === 'string' && typeof x.audit.creche === 'string' && /^\d{4}-\d\d-\d\d$/.test(x.audit.date) && objet(x.audit.fiche) && objet(x.audit.reponses) && criteres(x.audit.criteres)
      && Array.isArray(x.photos) && x.photos.every((p) => typeof p?.id === 'string' && image(p.image)));
  if (!ok) throw new Error('Ce fichier n’est pas une sauvegarde d’audits.');
}
