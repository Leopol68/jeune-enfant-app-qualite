// Génération des PDF (rapport d'audit, protocoles), entièrement sur l'appareil (hors ligne).
import { db } from './db.js';
import { blobToDataURL } from './photos.js';
import { axesActifs, ecarts } from './grille.js';
import { progress, axeStats, scaleMax, fmtNote, globalStats } from './stats.js';
import { fmtDate } from './util.js';
import { GROUPES, STATUTS, protocolesProgress } from './protocoles.js';

const COLORS = { 1: '#d4622a', 2: '#eea040', 3: '#6fa863', 4: '#2f6f62', NE: '#8a8f8d', none: '#b9b5ac' };
const BG = { 1: '#fbe6da', 2: '#fdf0dd', 3: '#e8f2e1', 4: '#dcebe6', NE: '#eeeeec', none: '#f3f1ec' };
const VERT = '#2f6f62';
const TEXTE = '#1f2a28';
const MUTED = '#6b7471';

const colorKey = (n) => (n == null ? 'none' : Math.min(4, Math.max(1, Math.round(n))));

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
  const [pdfMake, audit, photos, settings] = await Promise.all([
    loadPdfMake(), db.getAudit(auditId), db.photosOf(auditId), loadSettings(),
  ]);
  const photoData = new Map();
  for (const p of photos) photoData.set(p.id, { ...p, dataURL: await blobToDataURL(p.blob) });
  const doc = docDefinition(audit, [...photoData.values()], settings);
  const blob = await new Promise((res) => pdfMake.createPdf(doc).getBlob(res));
  return { blob, filename: nomFichier('Rapport-audit', audit) };
}

// PDF autonome : les protocoles de la crèche et leur statut.
export async function buildProtocoles(auditId) {
  const [pdfMake, audit, settings] = await Promise.all([loadPdfMake(), db.getAudit(auditId), loadSettings()]);
  const blob = await new Promise((res) => pdfMake.createPdf(protocolesDefinition(audit, settings)).getBlob(res));
  return { blob, filename: nomFichier('Protocoles', audit) };
}

function nomFichier(prefixe, audit) {
  const nom = (audit.fiche.nom_eaje || 'audit').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  return `${prefixe}-${nom}-${audit.dateAudit}.pdf`;
}

export async function loadSettings() {
  return {
    consultante: (await db.getSetting('consultante')) || '',
    structure: (await db.getSetting('structure')) || '',
    logo: (await db.getSetting('logo')) || null, // dataURL PNG/JPEG
    iaUrl: (await db.getSetting('iaUrl')) || '',
    iaCode: (await db.getSetting('iaCode')) || '',
  };
}

function pill(n, max, size = 11) {
  const k = colorKey(n);
  return {
    table: { body: [[{ text: [{ text: fmtNote(n), bold: true, fontSize: size }, { text: ` /${max}`, fontSize: size - 3 }], noWrap: true, color: n == null ? MUTED : '#ffffff', fillColor: n == null ? BG.none : COLORS[k], margin: [6, 2, 6, 2], alignment: 'center' }]] },
    layout: 'noBorders',
  };
}

function levelCell(niveau) {
  const k = niveau === 'NE' ? 'NE' : niveau == null ? 'none' : niveau;
  return { text: niveau == null ? '–' : String(niveau), bold: true, color: niveau == null ? MUTED : '#ffffff', fillColor: COLORS[k], alignment: 'center', margin: [0, 3, 0, 3] };
}

function docDefinition(audit, photos, settings) {
  const g = { ...audit.grille, axes: axesActifs(audit.grille) };
  const ec = ecarts(audit.grille);
  const max = scaleMax(audit);
  const p = progress(audit);
  const glob = globalStats(audit);
  const nom = audit.fiche.nom_eaje || 'Établissement';
  const libNiveau = (n) => (n === 'NE' ? g.option_non_evalue?.libelle : g.echelle.find((e) => e.valeur === n)?.libelle) || 'Non renseigné';
  const allCrit = g.axes.flatMap((a) => a.criteres.map((c) => ({ a, c, r: audit.reponses[c.id] || {} })));
  const forts = allCrit.filter((x) => typeof x.r.niveau === 'number' && x.r.niveau >= 3);
  const progres = allCrit.filter((x) => typeof x.r.niveau === 'number' && x.r.niveau <= 2);
  const rapport = audit.rapport || {};

  const content = [];

  // ---- Couverture ----
  if (settings.logo) content.push({ image: settings.logo, fit: [180, 90], alignment: 'left', margin: [0, 0, 0, 30] });
  else content.push({ text: '', margin: [0, 0, 0, 60] });
  content.push(
    { text: "RAPPORT D'AUDIT", fontSize: 12, bold: true, color: '#eea040', characterSpacing: 2, margin: [0, 80, 0, 6] },
    { text: 'Qualité d’accueil du jeune enfant', fontSize: 26, bold: true, color: VERT },
    { text: nom, fontSize: 20, margin: [0, 10, 0, 4] },
    { text: [audit.fiche.adresse, audit.fiche.gestionnaire && `Gestionnaire : ${audit.fiche.gestionnaire}`].filter(Boolean).join('\n'), color: MUTED },
    { canvas: [{ type: 'rect', x: 0, y: 0, w: 60, h: 4, color: '#eea040' }], margin: [0, 24, 0, 24] },
    { text: [{ text: "Date de l'audit : ", color: MUTED }, fmtDate(audit.dateAudit)] },
    settings.consultante ? { text: [{ text: 'Réalisé par : ', color: MUTED }, settings.consultante, settings.structure ? `, ${settings.structure}` : ''], margin: [0, 4, 0, 0] } : null,
    { text: `Référentiel : ${g.titre} (${g.source})${g.adapte ? ', adapté par la consultante' : ''}.`, fontSize: 9, color: MUTED, margin: [0, 160, 0, 0] },
    { text: '', pageBreak: 'after' },
  );

  // ---- 1. Présentation ----
  content.push(h1('1. Présentation de l’établissement'));
  content.push({
    table: { widths: [180, '*'], body: [
      ...g.fiche_etablissement.map((f) => [{ text: f.libelle, color: MUTED }, audit.fiche[f.id] || '–']),
      [{ text: "Date de l'audit", color: MUTED }, fmtDate(audit.dateAudit)],
    ] },
    layout: lightLines(), margin: [0, 0, 0, 16],
  });

  // ---- 2. Résultats ----
  content.push(h1('2. Résultats'));
  content.push({
    columns: [
      { width: 'auto', stack: [{ text: 'Note globale', color: MUTED, fontSize: 9, margin: [0, 0, 0, 3] }, pill(glob.moyenne, max, 20)] },
      { width: '*', margin: [20, 0, 0, 0], stack: [
        { text: `${p.done} critères renseignés sur ${p.total}. La note globale est la moyenne des critères notés ; les critères « non observés » n’y entrent pas.`, fontSize: 9, color: MUTED },
        { text: 'Échelle : ' + g.echelle.map((e) => `${e.valeur} = ${e.libelle}`).join(' · '), fontSize: 9, color: MUTED, margin: [0, 6, 0, 0] },
        ec.ajoutes + ec.modifies + ec.retires ? { text: `Critères adaptés à l’établissement : ${ec.ajoutes} ajouté(s), ${ec.modifies} modifié(s), ${ec.retires} retiré(s) par rapport au socle commun. La note globale ne se compare donc pas directement à celle d’un autre établissement.`, fontSize: 9, color: MUTED, margin: [0, 6, 0, 0] } : null,
      ].filter(Boolean) },
    ], margin: [0, 0, 0, 14],
  });
  content.push({
    table: { headerRows: 1, widths: ['*', 70, 150], body: [
      [th('Axe'), th('Note'), th('Niveau')],
      ...g.axes.map((a) => {
        const s = axeStats(audit, a);
        return [
          { text: `${a.numero}. ${a.titre}`, margin: [0, 3, 0, 3] },
          pill(s.moyenne, max),
          { canvas: gauge(s.moyenne, max, 140), margin: [0, 7, 0, 0] },
        ];
      }),
    ] },
    layout: lightLines(), margin: [0, 0, 0, 16],
  });

  // ---- 3. Points forts / marges ----
  content.push({ unbreakable: true, stack: [h1('3. Points forts et marges de progression'), { columns: [
    listBox('Points forts', forts, 3, BG[3], COLORS[4]),
    listBox('Marges de progression', progres, 1, BG[2], COLORS[1]),
  ], columnGap: 12, margin: [0, 0, 0, 16] }] });

  // ---- 4. Synthèse et recommandations ----
  if (rapport.synthese?.trim() || rapport.recommandations?.trim()) {
    content.push(h1('4. Synthèse et recommandations'));
    if (rapport.synthese?.trim()) content.push(h2('Synthèse'), para(rapport.synthese));
    if (rapport.recommandations?.trim()) content.push(h2('Recommandations et plan d’actions'), para(rapport.recommandations));
  }

  // ---- Détail par axe ----
  const n = rapport.synthese?.trim() || rapport.recommandations?.trim() ? 5 : 4;
  content.push({ text: '', pageBreak: 'before' }, h1(`${n}. Détail des observations`));
  for (const a of g.axes) {
    const s = axeStats(audit, a);
    content.push({
      columns: [{ width: '*', text: `${a.numero}. ${a.titre}`, fontSize: 13, bold: true, color: VERT }, { width: 'auto', ...pill(s.moyenne, max) }],
      margin: [0, 10, 0, 6],
    });
    for (const c of a.criteres) {
      const r = audit.reponses[c.id] || {};
      const pics = photos.filter((ph) => ph.critereId === c.id);
      const block = [{
        table: { widths: [26, '*'], body: [[
          levelCell(r.niveau),
          { stack: [
            { text: [{ text: c.id + '  ', color: VERT, bold: true, fontSize: 9 }, { text: c.libelle, bold: true }] },
            { text: `Indicateurs : ${c.indicateurs}`, fontSize: 9, color: MUTED, margin: [0, 2, 0, 0] },
            { text: `Niveau : ${libNiveau(r.niveau)}`, fontSize: 9, color: MUTED },
            r.commentaire?.trim() ? { text: r.commentaire.trim(), margin: [0, 5, 0, 0] } : null,
          ].filter(Boolean), margin: [8, 2, 0, 4] },
        ]] },
        layout: 'noBorders',
      }];
      if (pics.length) block.push(photoGrid(pics));
      content.push({ stack: block, margin: [0, 0, 0, 8], unbreakable: pics.length === 0 });
    }
  }

  return {
    pageSize: 'A4',
    pageMargins: [50, 55, 50, 55],
    info: { title: `Rapport d'audit - ${nom}`, author: settings.consultante || undefined },
    defaultStyle: { font: 'Roboto', fontSize: 10.5, color: TEXTE, lineHeight: 1.25 },
    content: content.filter(Boolean),
    footer: (page, pages) => page === 1 ? null : piedDePage(nom, audit, page, pages),
  };
}

const piedDePage = (nom, audit, page, pages) => ({
  columns: [
    { text: `${nom} · ${fmtDate(audit.dateAudit)}`, fontSize: 8, color: MUTED },
    { text: `${page} / ${pages}`, alignment: 'right', fontSize: 8, color: MUTED },
  ], margin: [50, 20, 50, 0],
});

const COULEUR_STATUT = { applique: COLORS[4], connu: COLORS[2], non_connu: COLORS[1] };

function protocolesDefinition(audit, settings) {
  const rep = audit.protocoles || {};
  const p = protocolesProgress(audit);
  const nom = audit.fiche.nom_eaje || 'Établissement';
  const auteur = [settings.consultante, settings.structure].filter(Boolean).join(', ');
  const statut = (id) => {
    const s = STATUTS.find((x) => x.v === rep[id]);
    return { text: s?.label ?? 'Non renseigné', bold: !!s, fontSize: 9, color: !s ? MUTED : s.v === 'connu' ? '#3b2b00' : '#ffffff', fillColor: s ? COULEUR_STATUT[s.v] : BG.none, alignment: 'center' };
  };
  const compteur = (n, label, color) => ({ stack: [{ text: String(n), fontSize: 18, bold: true, color }, { text: label, fontSize: 9, color: MUTED }] });
  const entete = { stack: [
    { text: 'Protocoles', fontSize: 20, bold: true, color: VERT },
    { text: nom, fontSize: 13, bold: true },
    { text: [`Audit du ${fmtDate(audit.dateAudit)}`, auteur && `Réalisé par ${auteur}`].filter(Boolean).join(' · '), fontSize: 9, color: MUTED },
  ] };
  return {
    pageSize: 'A4',
    pageMargins: [50, 40, 50, 45],
    info: { title: `Protocoles - ${nom}`, author: settings.consultante || undefined },
    defaultStyle: { font: 'Roboto', fontSize: 10, color: TEXTE, lineHeight: 1.1 },
    content: [
      { columns: settings.logo ? [entete, { width: 'auto', image: settings.logo, fit: [120, 50] }] : [entete], columnGap: 12, margin: [0, 0, 0, 10] },
      { columns: [
        ...STATUTS.map((s) => compteur(p.parStatut[s.v], s.label, COULEUR_STATUT[s.v])),
        compteur(p.total - p.done, 'Non renseigné', MUTED),
      ], margin: [0, 0, 0, 6] },
      ...GROUPES.map((g) => ({
        table: { headerRows: 1, keepWithHeaderRows: 1, dontBreakRows: true, widths: ['*', 85], body: [
          [{ text: g.titre, fontSize: 12, bold: true, color: VERT }, { ...th('Statut'), alignment: 'center' }],
          ...g.protocoles.map((x) => [{ text: `${Number(x.id.slice(1))}. ${x.titre}` }, statut(x.id)]),
        ] },
        layout: { ...lightLines(), paddingTop: () => 3.5, paddingBottom: () => 3.5 }, margin: [0, 6, 0, 0],
      })),
    ],
    footer: (page, pages) => piedDePage(nom, audit, page, pages),
  };
}

const h1 = (text) => ({ text, fontSize: 16, bold: true, color: VERT, margin: [0, 6, 0, 10] });
const h2 = (text) => ({ text, fontSize: 12, bold: true, margin: [0, 6, 0, 4] });
const th = (text) => ({ text, bold: true, color: MUTED, fontSize: 9 });
const para = (text) => ({ stack: text.trim().split(/\n{2,}/).map((t) => ({ text: t, margin: [0, 0, 0, 6] })), margin: [0, 0, 0, 8] });

function lightLines() {
  return {
    hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 0 : 0.5),
    vLineWidth: () => 0, hLineColor: () => '#dcd8cf',
    paddingTop: () => 5, paddingBottom: () => 5,
  };
}

function gauge(n, max, w) {
  const k = colorKey(n);
  return [
    { type: 'rect', x: 0, y: 0, w, h: 6, r: 3, color: '#eeebe4' },
    n == null ? null : { type: 'rect', x: 0, y: 0, w: Math.max(6, (w * n) / max), h: 6, r: 3, color: COLORS[k] },
  ].filter(Boolean);
}

function listBox(title, items, _lvl, bg, color) {
  const body = items.length
    ? items.map(({ c, r }) => ({ columns: [
        { width: 14, text: String(r.niveau), color: COLORS[r.niveau], bold: true, fontSize: 10 },
        { width: '*', text: c.libelle, fontSize: 9.5 },
      ], margin: [0, 0, 0, 4] }))
    : [{ text: 'Aucun critère dans cette catégorie.', fontSize: 9, color: MUTED }];
  return {
    width: '*',
    table: { widths: ['*'], body: [[{ stack: [{ text: title, bold: true, color, margin: [0, 0, 0, 6] }, ...body], fillColor: bg, margin: [8, 8, 8, 6] }]] },
    layout: 'noBorders',
  };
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
