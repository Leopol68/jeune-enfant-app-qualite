// Rapport d'audit en PDF, généré sur l'appareil (hors ligne).
import { db, loadSettings } from './db.js';
import { blobToDataURL } from './photos.js';
import { loadStructure } from './grille.js';
import { NON_VU, avancement, fmtNote, moyenne, niveau, palier, parAxe, pointsForts, priorites } from './notes.js';
import { fmtDate, slug } from './util.js';

const COLORS = { 1: '#d4622a', 2: '#eea040', 3: '#6fa863', 4: '#2f6f62', NE: '#8a8f8d', none: '#b9b5ac' };
const FOND = { fort: '#dcebe6', travail: '#fdf0dd' };
const VERT = '#2f6f62';
const TEXTE = '#1f2a28';
const MUTED = '#6b7471';

let pdfMakeLoading;
function loadPdfMake() {
  if (window.pdfMake?.vfs) return Promise.resolve(window.pdfMake);
  pdfMakeLoading ||= (async () => {
    for (const src of ['vendor/pdfmake/pdfmake.min.js', 'vendor/pdfmake/vfs_fonts.js']) {
      await new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = src; s.onload = res; s.onerror = () => rej(new Error('Chargement de ' + src + ' impossible'));
        document.head.append(s);
      });
    }
    return window.pdfMake;
  })();
  return pdfMakeLoading;
}

export async function buildReport(auditId) {
  const [pdfMake, audit, photos, settings, structure] = await Promise.all([loadPdfMake(), db.getAudit(auditId), db.photosOf(auditId), loadSettings(), loadStructure()]);
  const images = [];
  for (const p of photos) images.push({ ...p, dataURL: await blobToDataURL(p.blob) });
  const blob = await new Promise((res) => pdfMake.createPdf(definition(audit, images, settings, structure)).getBlob(res));
  return { blob, filename: `Rapport-audit-${slug(audit.creche)}-${audit.date}.pdf` };
}

function pastille(n, taille = 11) {
  return {
    table: { body: [[{ text: [{ text: fmtNote(n), bold: true, fontSize: taille }, { text: ' /4', fontSize: taille - 3 }], noWrap: true, color: n == null ? MUTED : '#ffffff', fillColor: n == null ? '#f3f1ec' : COLORS[palier(n)], margin: [6, 2, 6, 2], alignment: 'center' }]] },
    layout: 'noBorders',
  };
}

function definition(audit, photos, settings, { axes, echelle }) {
  const { fait, total } = avancement(audit), f = audit.fiche, resultats = parAxe(audit, axes);
  const commentaire = (c) => audit.reponses[c.id]?.commentaire?.trim();
  const photosDe = (c) => photos.filter((p) => p.critereId === c.id);
  const observe = (c) => typeof niveau(audit, c) === 'number' || commentaire(c) || photosDe(c).length;
  const ligneFiche = (label, v) => (v ? { text: [{ text: `${label} : `, color: MUTED }, String(v)], margin: [0, 0, 0, 4] } : null);

  const content = [
    // Couverture : tout ce qui présente la crèche, une seule fois
    settings.logo ? { image: settings.logo, fit: [180, 90], margin: [0, 0, 0, 30] } : { text: '', margin: [0, 0, 0, 60] },
    { text: "RAPPORT D'AUDIT", fontSize: 12, bold: true, color: '#c04f17', characterSpacing: 2, margin: [0, 80, 0, 6] },
    { text: 'Qualité d’accueil du jeune enfant', fontSize: 26, bold: true, color: VERT },
    { text: audit.creche, fontSize: 20, margin: [0, 10, 0, 4] },
    { canvas: [{ type: 'rect', x: 0, y: 0, w: 60, h: 4, color: '#eea040' }], margin: [0, 20, 0, 24] },
    ligneFiche('Visite', fmtDate(audit.date)),
    ligneFiche('Réalisée par', [settings.consultante, settings.structure].filter(Boolean).join(', ')),
    ligneFiche('Gestionnaire', f.gestionnaire), ligneFiche('Adresse', f.adresse), ligneFiche('Places agréées', f.places), ligneFiche('Salarié·e·s', f.salaries),
    { text: 'Critères établis à partir du projet d’évaluation de la qualité d’accueil EAJE (Caf) et du référentiel national de la qualité d’accueil du jeune enfant (2025), puis adaptés à la crèche. Les notes ne se comparent donc pas d’une crèche à l’autre.', fontSize: 9, color: MUTED, margin: [0, 130, 0, 0] },

    { ...h1('Résultats'), pageBreak: 'before' },
    { columns: [{ width: 'auto', stack: [{ text: 'Note globale', color: MUTED, fontSize: 9, margin: [0, 0, 0, 3] }, pastille(moyenne(audit), 20)] },
      { width: '*', margin: [20, 0, 0, 0], fontSize: 9, color: MUTED, stack: [
        { text: `${fait} critères renseignés sur ${total}. Les notes sont des moyennes ; un critère non observé n’y entre pas.` },
        { text: echelle.map((e) => `${e.valeur} = ${e.libelle}`).join(' · '), margin: [0, 6, 0, 0] }] }], margin: [0, 0, 0, 14] },
    { table: { widths: ['*', 150, 50], body: resultats.map(({ axe, moyenne: m }) => [{ text: axe.titre, margin: [0, 3, 0, 3] }, { canvas: gauge(m, 140), margin: [0, 8, 0, 0] }, pastille(m)]) }, layout: lightLines(), margin: [0, 0, 0, 16] },
    { columns: [encadre('À travailler', priorites(audit), audit, FOND.travail, '#b04d1c', 'Aucun critère noté 1 ou 2.'), encadre('Points forts', pointsForts(audit), audit, FOND.fort, VERT, 'Aucun critère noté 4.')], columnGap: 12, margin: [0, 0, 0, 16] },

    ...(audit.synthese.trim() ? [h1('Synthèse'), para(audit.synthese)] : []),
    ...(audit.actions.trim() ? [h1('Recommandations'), para(audit.actions)] : []),
    { ...h1('Détail des observations'), pageBreak: 'before' },
  ];
  for (const { axe, criteres, moyenne: m } of resultats) {
    // Le titre d'axe reste avec sa première ligne, sans se couper en bas de page.
    const blocs = [{ columns: [{ width: '*', text: axe.titre, fontSize: 13, bold: true, color: VERT }, { width: 'auto', ...pastille(m) }], margin: [0, 10, 0, 6] }];
    for (const c of criteres.filter(observe)) {
      const n = niveau(audit, c), siennes = photosDe(c);
      blocs.push({ stack: [{ table: { widths: [26, '*'], body: [[
        { text: n ?? '–', fontSize: n === NON_VU ? 8 : 10.5, bold: true, color: '#ffffff', fillColor: COLORS[n ?? 'none'], alignment: 'center', margin: [0, 3, 0, 3] },
        { stack: [{ text: [{ text: `${c.id}. `, color: MUTED }, { text: c.libelle, bold: true }] }, commentaire(c) ? { text: commentaire(c), margin: [0, 3, 0, 0] } : null].filter(Boolean), margin: [8, 2, 0, 2] },
      ]] }, layout: 'noBorders' }, siennes.length ? photoGrid(siennes) : null].filter(Boolean), margin: [0, 0, 0, 5], unbreakable: !siennes.length });
    }
    const reste = criteres.filter((c) => !observe(c));
    if (reste.length) blocs.push({ text: `Non observé : ${reste.map((c) => c.libelle).join(' ; ')}.`, fontSize: 9, color: MUTED, margin: [0, 2, 0, 6] });
    const avecPhotos = blocs[1].unbreakable === false;
    content.push(avecPhotos ? { stack: [blocs[0]], unbreakable: true } : { stack: blocs.slice(0, 2), unbreakable: true }, ...blocs.slice(avecPhotos ? 1 : 2));
  }
  return {
    pageSize: 'A4', pageMargins: [50, 55, 50, 55],
    info: { title: `Rapport d'audit - ${audit.creche}`, author: settings.consultante || undefined },
    defaultStyle: { font: 'Roboto', fontSize: 10.5, color: TEXTE, lineHeight: 1.25 },
    content: content.filter(Boolean),
    footer: (page, pages) => page === 1 ? null : { columns: [{ text: `${audit.creche} · ${fmtDate(audit.date)}`, fontSize: 8, color: MUTED }, { text: `${page} / ${pages}`, alignment: 'right', fontSize: 8, color: MUTED }], margin: [50, 20, 50, 0] },
  };
}

function encadre(titre, criteres, audit, fond, color, vide) {
  const lignes = criteres.length ? criteres.map((c) => ({ columns: [{ width: 14, text: String(niveau(audit, c)), color: COLORS[niveau(audit, c)], bold: true }, { width: '*', text: c.libelle, fontSize: 9.5 }], margin: [0, 0, 0, 4] })) : [{ text: vide, fontSize: 9, color: MUTED }];
  return { width: '*', table: { widths: ['*'], body: [[{ stack: [{ text: titre, bold: true, color, margin: [0, 0, 0, 6] }, ...lignes], fillColor: fond, margin: [8, 8, 8, 6] }]] }, layout: 'noBorders' };
}

const h1 = (text) => ({ text, fontSize: 16, bold: true, color: VERT, margin: [0, 6, 0, 10] });
const para = (text) => ({ stack: text.trim().split(/\n{2,}/).map((t) => ({ text: t, margin: [0, 0, 0, 6] })), margin: [0, 0, 0, 8] });

function lightLines() {
  return {
    hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 0 : 0.5),
    vLineWidth: () => 0, hLineColor: () => '#dcd8cf',
    paddingTop: () => 5, paddingBottom: () => 5,
  };
}

function gauge(n, w) {
  return [
    { type: 'rect', x: 0, y: 0, w, h: 6, r: 3, color: '#eeebe4' },
    n == null ? null : { type: 'rect', x: 0, y: 0, w: (w * n) / 4, h: 6, r: 3, color: COLORS[palier(n)] },
  ].filter(Boolean);
}

function photoGrid(pics) {
  const W = 235;
  const cells = pics.map((p) => ({
    stack: [
      { image: p.dataURL, fit: [W, 170] },
      p.legende ? { text: p.legende, fontSize: 8, italics: true, color: MUTED, margin: [0, 2, 0, 0] } : null,
    ].filter(Boolean),
    unbreakable: true,
  }));
  const rows = [];
  for (let i = 0; i < cells.length; i += 2) rows.push({ columns: [cells[i], cells[i + 1] || { text: '' }], columnGap: 12, margin: [34, 4, 0, 4] });
  return { stack: rows };
}
