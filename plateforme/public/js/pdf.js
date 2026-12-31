// Registres en PDF, créés sur l'appareil. On les affiche d'abord ; l'impression reste un choix.
import { afficher, encadree, html, ico } from './outils.js';

let moteur;
const charger = () => (moteur ??= (async () => {
  for (const f of ['pdfmake.min.js', 'vfs_fonts.js']) await new Promise((ok, non) => {
    const s = document.createElement('script'); s.src = new URL(`../gen/pdfmake/${f}`, import.meta.url).href;
    s.onload = ok; s.onerror = () => non(new Error('Le PDF n’a pas pu être préparé. Regardez si l’appareil est connecté, puis réessayez.')); document.head.append(s);
  });
  return window.pdfMake;
})().catch((e) => { moteur = null; throw e; }));

export const tableau = (colonnes, corps) => ({ table: { headerRows: 1, dontBreakRows: true, keepWithHeaderRows: 1, widths: colonnes.map((c) => c[1]), body: [colonnes.map((c) => ({ text: c[0], bold: true, color: '#4d635b' })), ...corps] },
  layout: { hLineWidth: (i) => (i ? 0.5 : 0), vLineWidth: () => 0, hLineColor: () => '#c9dac9', paddingTop: () => 2.5, paddingBottom: () => 2.5, paddingLeft: () => 3, paddingRight: () => 3 } });

/** Sans tableau : donner seulement « avant ». Avec « page » : une définition pdfmake complète. Tableau : { titre, creche, detail, avant, colonnes: [[titre, largeur]], lignes }. Une ligne d'une seule case sert d'intertitre. Une case est un texte ou un bloc pdfmake. */
async function creer({ titre, creche, detail, avant = [], colonnes = [], lignes = [], nom, page, taille = 8.5 }) {
  const pdf = await charger(), n = colonnes.length, le = new Date().toLocaleDateString('fr-FR');
  const corps = lignes.map((l) => (l.length === 1 ? [{ text: l[0], colSpan: n, bold: true, color: '#1e4f44', fillColor: '#e6f0e4' }, ...Array(n - 1).fill('')] : l.map((c) => (typeof c === 'object' ? c : String(c)))));
  const blob = await new Promise((ok) => pdf.createPdf(page ?? {
    pageSize: 'A4', pageMargins: [34, 34, 34, 40], info: { title: `${titre}, ${creche}` }, defaultStyle: { fontSize: taille, color: '#1d2f2a' },
    content: [{ text: titre, fontSize: 15, bold: true, color: '#1e4f44' }, { text: `${creche}. ${detail}`, color: '#4d635b', margin: [0, 2, 0, 10] }, ...avant, ...(n ? [tableau(colonnes, corps)] : [])],
    footer: (p, total) => ({ columns: [`Document créé le ${le}`, { text: `Page ${p} sur ${total}`, alignment: 'right' }], margin: [34, 14, 34, 0], fontSize: 7.5, color: '#4d635b' }),
  }).getBlob(ok));
  return new File([blob], `${nom}.pdf`, { type: 'application/pdf' });
}

/** Prépare le PDF de ce qui est à l'écran, puis propose de le voir. Rien ne s'imprime tout seul. Le lien doit être prêt avant l'appui : Safari bloque sinon le nouvel onglet. */
export function zonePdf(zone) {
  let tour = 0, attente, adresse;
  return (donnees, delai = 0) => {
    const moi = ++tour; clearTimeout(attente);
    if (donnees.lignes && !donnees.lignes.length) return afficher(zone, '');
    if (encadree()) return afficher(zone, html`<p class="note">Le PDF s’ouvre dans l’appli en ligne, pas dans cet aperçu.</p>`);
    afficher(zone, html`<button class="bouton doux" disabled>Le PDF se prépare…</button>`);
    attente = setTimeout(async () => {
      try {
        const fichier = await creer(donnees); if (moi !== tour) return;
        if (adresse) setTimeout((a) => URL.revokeObjectURL(a), 60_000, adresse);
        adresse = URL.createObjectURL(fichier); const partage = navigator.canShare?.({ files: [fichier] });
        afficher(zone, html`<div class="actions"><a class="bouton" href="${adresse}" target="_blank" rel="noopener">${ico('audit')} ${donnees.bouton ?? 'Voir le PDF'}</a>${partage ? html`<button class="bouton doux" data-a="partager">${ico('imprimer')} Imprimer ou partager</button>` : ''}</div>`, {
          partager: async () => { try { await navigator.share({ files: [fichier] }); } catch (e) { if (e.name !== 'AbortError') throw new Error('Le partage a échoué. Ouvrez le PDF, puis imprimez-le.'); } },
        });
      } catch (e) { if (moi === tour) afficher(zone, html`<p class="note">${e.message}</p>`); }
    }, delai);
  };
}
