import { db, requestPersistence, storageEstimate } from './db.js';
import { compressImage, blobToDataURL, dataURLToBlob } from './photos.js';
import { h, uid, debounce, fmtDate, fmtBytes, shareOrDownload } from './util.js';
import { buildProtocoles, buildReport, loadSettings } from './report.js';
import { progress, axeStats, scaleMax, fmtNote, levelClass, globalStats, pourcent } from './stats.js';
import { GROUPES, STATUTS, protocolesProgress } from './protocoles.js';
import { MAX_TEXTE, axesActifs, depuisSocle, ecarts, loadSocle, resetSocle, saveSocle, validerSocle } from './grille.js';
import { editeurGrille } from './editeur.js';
import { ajouterALaListe, existe, lireLignes, listeDepart, loadListe, rechercher, saveListe, selectAxe, validerListe } from './biblio.js';
import { loadQuiz, importQuiz, saveLienKahoot } from './quiz.js';

const view = document.getElementById('view');
const titleEl = document.getElementById('title');
const backBtn = document.getElementById('btn-back');
let objectURLs = [];
// Enregistrement en attente : à terminer avant de relire l'audit, sinon la dernière frappe serait perdue.
let pendingSave = null;
let retourListe = '#/'; // écran d'où l'on a ouvert la liste de critères
window.addEventListener('pagehide', () => { if (pendingSave) pendingSave(); });

// ---------- Démarrage ----------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
requestPersistence();
updateNet();
window.addEventListener('online', updateNet);
window.addEventListener('offline', updateNet);
window.addEventListener('hashchange', route);
let backTo = '#/';
backBtn.addEventListener('click', () => { location.hash = backTo; });
route();

function updateNet() {
  const el = document.getElementById('net');
  el.textContent = navigator.onLine ? 'En ligne' : 'Hors ligne';
  el.className = 'net ' + (navigator.onLine ? 'on' : 'off');
}

export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 2500);
}

function clearURLs() { objectURLs.forEach(URL.revokeObjectURL); objectURLs = []; }
function objURL(blob) { const u = URL.createObjectURL(blob); objectURLs.push(u); return u; }

async function route() {
  if (pendingSave) await pendingSave();
  if (!location.hash.startsWith('#/liste')) retourListe = location.hash || '#/';
  clearURLs();
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  try {
    if (parts[0] === 'audit' && parts[1]) await renderAuditSection(parts[1], parts[2], parts[3]);
    else if (parts[0] === 'socle') await renderSocle();
    else if (parts[0] === 'liste') await renderListe();
    else await renderHome();
  } catch (err) {
    console.error(err);
    view.replaceChildren(h('p', { class: 'error', text: 'Erreur : ' + err.message }));
  }
  window.scrollTo(0, 0);
}

// ---------- Accueil : liste des audits ----------
async function renderHome() {
  titleEl.textContent = 'Audits qualité EAJE';
  backBtn.hidden = true;
  const audits = (await db.listAudits()).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

  const nameInput = h('input', { type: 'text', placeholder: 'Nom de la crèche', required: true, id: 'new-name' });
  const dateInput = h('input', { type: 'date', value: new Date().toISOString().slice(0, 10), required: true, id: 'new-date' });
  const departInput = h('select', { id: 'new-depart' },
    h('option', { value: '', text: 'Socle commun' }),
    audits.map((a) => h('option', { value: a.id, text: `Critères de ${a.fiche.nom_eaje || 'Sans nom'} (${fmtDate(a.dateAudit)})` })));
  const form = h('form', { class: 'card new-audit', onsubmit: async (e) => {
    e.preventDefault();
    const a = await createAudit(nameInput.value.trim(), dateInput.value, departInput.value);
    location.hash = `#/audit/${a.id}`;
  } },
    h('h2', { text: 'Nouvel audit' }),
    h('div', { class: 'row' },
      h('label', {}, 'Crèche', nameInput),
      h('label', {}, "Date d'audit", dateInput),
      h('label', {}, 'Critères de départ', departInput),
      h('button', { type: 'submit', class: 'primary', text: 'Créer' })));

  const list = h('div', { class: 'audit-list' },
    audits.length ? audits.map(auditRow) : h('p', { class: 'muted', text: 'Aucun audit pour le moment.' }));

  const importInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: (e) => importAudit(e.target.files[0]) });
  const est = await storageEstimate();
  const tools = h('div', { class: 'card tools' },
    h('h2', { text: 'Sauvegarde' }),
    h('p', { class: 'muted', text: "Les audits sont enregistrés sur cet iPad uniquement. Exportez chaque audit terminé (bouton « Exporter ») et rangez le fichier dans Fichiers ou iCloud Drive." }),
    h('button', { text: 'Importer un audit (.json)', onclick: () => importInput.click() }),
    importInput,
    est ? h('p', { class: 'muted small', text: `Espace utilisé : ${fmtBytes(est.usage || 0)}${est.quota ? ' sur ' + fmtBytes(est.quota) : ''}` }) : null);

  view.replaceChildren(form, h('h2', { class: 'section', text: 'Mes audits' }), list,
    h('a', { class: 'card socle-link', href: '#/socle' }, h('strong', { text: 'Socle commun de critères ›' }), h('span', { class: 'muted', text: 'Les critères de base de chaque nouvel audit' })),
    h('a', { class: 'card socle-link', href: '#/liste' }, h('strong', { text: 'Ma liste de critères ›' }), h('span', { class: 'muted', text: 'Tous les critères dans lesquels choisir pour le socle et pour chaque crèche' })),
    await settingsCard(), tools);
}

function auditRow(a) {
  const p = progress(a);
  const nom = a.fiche.nom_eaje || 'Sans nom';
  return h('div', { class: 'card audit-row' },
    h('a', { href: `#/audit/${a.id}`, class: 'audit-link' },
      h('strong', { text: nom }),
      h('span', { class: 'muted', text: `${fmtDate(a.dateAudit)} · ${p.done}/${p.total} critères` }),
      h('div', { class: 'bar' }, h('div', { style: `width:${pourcent(p)}%` }))),
    h('div', { class: 'row-actions' },
      h('button', { text: 'Exporter', onclick: () => exportAudit(a.id) }),
      h('button', { class: 'danger', text: 'Supprimer', onclick: async () => {
        if (!confirm(`Supprimer définitivement l'audit « ${nom} » et ses photos ?`)) return;
        await db.deleteAudit(a.id);
        toast('Audit supprimé');
        route();
      } })));
}

async function createAudit(nom, date, departId) {
  const depart = departId ? await db.getAudit(departId) : null;
  const grille = depart ? structuredClone(depart.grille) : depuisSocle(await loadSocle());
  const now = new Date().toISOString();
  const audit = {
    id: uid(),
    createdAt: now,
    updatedAt: now,
    dateAudit: date,
    // Copie de la grille : un audit garde ses critères même si le socle évolue.
    grille,
    fiche: Object.fromEntries(grille.fiche_etablissement.map((f) => [f.id, ''])),
    reponses: {},
  };
  audit.fiche.nom_eaje = nom;
  await db.putAudit(audit);
  return audit;
}

// ---------- Export / import ----------
async function exportAudit(id) {
  const audit = await db.getAudit(id);
  const photos = await db.photosOf(id);
  const payload = {
    format: 'audit-eaje', formatVersion: 1, exportedAt: new Date().toISOString(),
    audit,
    photos: await Promise.all(photos.map(async (p) => ({ ...p, blob: undefined, dataURL: await blobToDataURL(p.blob) }))),
  };
  const nom = (audit.fiche.nom_eaje || 'audit').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  const filename = `audit-${nom}-${audit.dateAudit}.json`;
  const r = await shareOrDownload(filename, new Blob([JSON.stringify(payload)], { type: 'application/json' }));
  if (r === 'downloaded') toast('Export prêt');
}

async function importAudit(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.format !== 'audit-eaje' || !data.audit?.id) throw new Error("Ce fichier n'est pas un export d'audit.");
    const exists = await db.getAudit(data.audit.id);
    if (exists && !confirm('Cet audit existe déjà sur cet iPad. Le remplacer par le fichier importé ?')) return;
    if (exists) await db.deleteAudit(data.audit.id);
    await db.putAudit(data.audit);
    for (const p of data.photos || []) {
      const { dataURL, ...rest } = p;
      await db.putPhoto({ ...rest, blob: await dataURLToBlob(dataURL) });
    }
    toast('Audit importé');
    route();
  } catch (err) {
    alert('Import impossible : ' + err.message);
  }
}

// ---------- Écran d'audit ----------
function setBack(label, hash) {
  backBtn.hidden = false;
  backBtn.textContent = '‹ ' + label;
  backTo = hash;
}

async function renderAuditSection(id, section, detail) {
  const audit = await db.getAudit(id);
  if (!audit) { location.hash = '#/'; return; }
  const menu = `#/audit/${id}`;
  if (section) setBack('Menu', menu); else setBack('Audits', '#/');
  titleEl.textContent = audit.fiche.nom_eaje || 'Audit';

  const status = h('span', { class: 'save-status muted', text: 'Enregistré' });
  const persist = async () => {
    pendingSave = null;
    audit.updatedAt = new Date().toISOString();
    await db.putAudit(audit);
    status.textContent = 'Enregistré';
  };
  const saveSoon = debounce(persist, 400);
  const markDirty = () => {
    status.textContent = 'Enregistrement…';
    pendingSave = () => { saveSoon.cancel(); return persist(); };
    saveSoon();
  };
  const ctx = { persist, saveSoon, markDirty };
  const page = (content) => view.replaceChildren(h('div', { class: 'section-page' }, h('div', { class: 'status-line' }, status), content));

  if (!section) view.replaceChildren(await renderMenu(audit));
  else if (section === 'infos' || section === 'fiche') page(renderFiche(audit, markDirty));
  else if (section === 'protocoles') page(renderProtocoles(audit, persist));
  else if (section === 'criteres') { setBack('Évaluation', `${menu}/evaluation`); page(renderCriteres(audit, await loadListe(), markDirty)); }
  else if (section === 'quiz') {
    const liste = await loadQuiz();
    const quiz = liste.find((q) => q.id === detail);
    if (quiz?.questions) { setBack('Quiz', `${menu}/quiz`); view.replaceChildren(renderQuiz(quiz)); }
    else view.replaceChildren(renderQuizListe(audit, liste));
  } else await renderEvaluation(audit, section === 'evaluation' ? axesActifs(audit.grille)[0]?.id ?? 'synthese' : section, status, ctx);
}

// ---------- Sous-menu d'un audit ----------
async function renderMenu(audit) {
  const fiche = audit.grille.fiche_etablissement;
  const remplis = fiche.filter((f) => String(audit.fiche[f.id] ?? '').trim()).length;
  const evaluation = progress(audit);
  const protocoles = protocolesProgress(audit);
  const quiz = await loadQuiz();
  const kahoots = quiz.filter((q) => q.kahoot).length;
  const tuiles = [
    { section: 'protocoles', titre: 'Protocoles', texte: 'Connu, appliqué ou non connu par l’équipe', etat: `${protocoles.done}/${protocoles.total} renseignés`, part: protocoles.done / protocoles.total },
    { section: 'evaluation', titre: 'Évaluation globale', texte: 'Notation par axe, synthèse et rapport PDF', etat: `${evaluation.done}/${evaluation.total} critères notés`, part: pourcent(evaluation) / 100 },
    { section: 'infos', titre: 'Infos générales', texte: 'Fiche de la crèche', etat: `${remplis}/${fiche.length} champs remplis`, part: remplis / fiche.length },
    { section: 'quiz', titre: 'Quiz', texte: 'Quiz par protocole et liens Kahoot', etat: `${quiz.filter((q) => q.questions).length} quiz · ${kahoots} lien${kahoots > 1 ? 's' : ''} Kahoot` },
  ];
  return h('div', {},
    h('p', { class: 'muted', text: `Audit du ${fmtDate(audit.dateAudit)}` }),
    h('nav', { class: 'menu-grid', 'aria-label': 'Menu de l’audit' }, tuiles.map((t) =>
      h('a', { class: 'card menu-tile', href: `#/audit/${audit.id}/${t.section}` },
        h('h2', { text: t.titre }),
        h('span', { class: 'muted', text: t.texte }),
        h('span', { class: 'menu-state', text: t.etat }),
        t.part == null ? null : h('div', { class: 'bar' }, h('div', { style: `width:${100 * t.part}%` }))))));
}

// Bouton qui génère un PDF sur l'appareil, puis ouvre le partage (ou le télécharge).
function boutonPdf(libelle, succes, generer) {
  const btn = h('button', { type: 'button', class: 'primary big-btn', text: libelle, onclick: async () => {
    btn.disabled = true; btn.textContent = 'Génération en cours…';
    try {
      const { blob, filename } = await generer();
      const r = await shareOrDownload(filename, blob);
      if (r === 'downloaded') toast(succes);
    } catch (err) {
      console.error(err);
      alert('Le PDF n’a pas pu être généré : ' + err.message);
    } finally {
      btn.disabled = false; btn.textContent = libelle;
    }
  } });
  return btn;
}

// ---------- Protocoles ----------
function renderProtocoles(audit, persist) {
  const rep = (audit.protocoles ||= {});
  const resume = h('p', { class: 'muted proto-summary' });
  const paintResume = () => {
    const p = protocolesProgress(audit);
    resume.textContent = `${p.done}/${p.total} renseignés · ` + STATUTS.map((s) => `${s.label} : ${p.parStatut[s.v]}`).join(' · ');
  };
  paintResume();
  return h('div', {},
    h('h2', { class: 'section', text: 'Protocoles' }),
    h('p', { class: 'muted', text: 'Pour chaque protocole, l’équipe indique sa situation. Un second appui efface la réponse.' }),
    resume,
    boutonPdf('Générer le PDF des protocoles', 'PDF généré', async () => { await persist(); return buildProtocoles(audit.id); }),
    GROUPES.map((g) => [h('h3', { class: 'proto-group', text: g.titre }), h('div', { class: 'card proto-list' }, g.protocoles.map((p) => {
      const boutons = h('div', { class: 'proto-choices', role: 'group', 'aria-label': p.titre });
      const paint = () => boutons.querySelectorAll('button').forEach((b) => {
        const on = rep[p.id] === b.dataset.v;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on);
      });
      boutons.append(...STATUTS.map((s) => h('button', { type: 'button', class: `proto-btn proto-${s.v}`, 'data-v': s.v, text: s.label, onclick: async () => {
        if (rep[p.id] === s.v) delete rep[p.id]; else rep[p.id] = s.v;
        paint();
        paintResume();
        await persist();
      } })));
      paint();
      return h('div', { class: 'proto-row', id: p.id }, h('span', { class: 'proto-title', text: `${Number(p.id.slice(1))}. ${p.titre}` }), boutons);
    }))]).flat());
}

// ---------- Quiz ----------
function renderQuizListe(audit, liste) {
  const importInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const n = await importQuiz(f);
      toast(`${n} quiz importés`);
      route();
    } catch (err) {
      alert('Import impossible : ' + err.message);
    }
  } });
  const importe = liste.some((q) => q.questions);
  return h('div', { class: 'section-page' },
    h('h2', { class: 'section', text: 'Quiz' }),
    h('div', { class: importe ? 'row quiz-import' : 'card warn' },
      importe ? null : h('p', { text: 'Les questions ne sont pas encore sur cet iPad. Importez le fichier de quiz une seule fois : il servira pour tous les audits, même hors ligne.' }),
      h('button', { type: 'button', text: importe ? 'Mettre à jour les quiz (.json)' : 'Importer les quiz (.json)', onclick: () => importInput.click() }),
      importInput),
    h('div', { class: 'card proto-list' }, liste.map((q) => quizRow(audit, q))));
}

function quizRow(audit, q) {
  const erreur = h('p', { class: 'error small', role: 'alert' });
  const champ = h('input', { type: 'url', value: q.kahoot, placeholder: 'https://create.kahoot.it/share/…', 'aria-label': `Lien Kahoot : ${q.titre}` });
  const form = h('form', { class: 'kahoot-form', hidden: true, novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    try {
      await saveLienKahoot(q.id, champ.value);
      toast(champ.value.trim() ? 'Lien Kahoot enregistré' : 'Lien Kahoot retiré');
      row.replaceWith(quizRow(audit, (await loadQuiz()).find((x) => x.id === q.id)));
    } catch (err) {
      erreur.textContent = err.message;
    }
  } }, h('div', { class: 'row' }, h('label', {}, 'Lien Kahoot (laisser vide pour le retirer)', champ), h('button', { type: 'submit', class: 'primary', text: 'Enregistrer' })), erreur);
  const row = h('div', { class: 'proto-row', id: `quiz-${q.id}` },
    h('span', { class: 'proto-title' }, `${Number(q.id.slice(1))}. ${q.titre}`,
      q.questions ? h('span', { class: 'muted small', text: ` · ${q.questions.length} questions` }) : null),
    h('div', { class: 'proto-choices' },
      q.questions ? h('a', { class: 'button primary', href: `#/audit/${audit.id}/quiz/${q.id}`, text: 'Ouvrir le quiz' }) : null,
      q.kahoot ? h('a', { class: 'button kahoot', href: q.kahoot, target: '_blank', rel: 'noopener', text: 'Kahoot ↗' }) : null,
      h('button', { type: 'button', text: q.kahoot ? 'Modifier le lien' : '+ Lien Kahoot', onclick: () => { form.hidden = !form.hidden; if (!form.hidden) champ.focus(); } })),
    form);
  return row;
}

function renderQuiz(quiz) {
  const choix = quiz.questions.map(() => null);
  const score = h('p', { class: 'quiz-score', role: 'status' });
  const cartes = quiz.questions.map((q, i) => {
    const correction = h('p', { class: 'quiz-fix', hidden: true }, h('b', { text: 'Bonne réponse : ' }), q.choix[q.reponse], q.precision ? h('span', { class: 'muted', text: ` · ${q.precision}` }) : null);
    return h('fieldset', { class: 'card quiz-q' },
      h('legend', { text: `${i + 1}. ${q.question}` }),
      q.choix.map((c, k) => h('label', { class: 'quiz-choice' },
        h('input', { type: 'radio', name: `q${i}`, onchange: () => { choix[i] = k; } }), h('span', { text: c }))),
      correction);
  });
  const corriger = h('button', { type: 'button', class: 'primary big-btn', text: 'Corriger', onclick: () => {
    const restantes = choix.filter((c) => c == null).length;
    if (restantes && !confirm(`${restantes} question(s) sans réponse. Corriger quand même ?`)) return;
    cartes.forEach((carte, i) => {
      const { reponse } = quiz.questions[i];
      carte.classList.add(choix[i] === reponse ? 'juste' : 'faux');
      carte.querySelectorAll('.quiz-choice').forEach((l, k) => l.classList.toggle('bonne', k === reponse));
      carte.querySelectorAll('input').forEach((el) => { el.disabled = true; });
      carte.querySelector('.quiz-fix').hidden = false;
    });
    score.textContent = `Score : ${choix.filter((c, i) => c === quiz.questions[i].reponse).length} / ${choix.length}`;
    corriger.hidden = true;
    recommencer.hidden = false;
    window.scrollTo(0, 0);
  } });
  const recommencer = h('button', { type: 'button', class: 'big-btn', hidden: true, text: 'Recommencer', onclick: route });
  return h('div', { class: 'section-page' },
    h('h2', { class: 'section', text: quiz.titre }),
    score, cartes,
    h('div', { class: 'pager' }, h('span'), corriger, recommencer));
}

// ---------- Critères : grille de l'audit et socle commun ----------
function renderCriteres(audit, liste, markDirty) {
  const resume = h('p', { class: 'muted ecarts' });
  const peindre = () => {
    const e = ecarts(audit.grille);
    resume.textContent = `Par rapport au socle commun : ${e.ajoutes} ajouté(s), ${e.modifies} modifié(s), ${e.retires} retiré(s).`;
  };
  peindre();
  return h('div', {},
    h('h2', { class: 'section', text: 'Critères de cette crèche' }),
    h('p', { class: 'muted', text: 'Ces changements ne concernent que cet audit. Le socle commun et les autres crèches ne bougent pas.' }),
    resume,
    editeurGrille(audit.grille, { estSocle: false, liste, reponses: audit.reponses, onChange: () => { peindre(); markDirty(); } }));
}

async function renderSocle() {
  setBack('Audits', '#/');
  titleEl.textContent = 'Socle commun de critères';
  const [socle, liste] = await Promise.all([loadSocle(), loadListe()]);
  const status = h('span', { class: 'save-status muted', text: 'Enregistré' });
  const persist = async () => { pendingSave = null; await saveSocle(socle); status.textContent = 'Enregistré'; };
  const saveSoon = debounce(persist, 400);
  const onChange = () => {
    status.textContent = 'Enregistrement…';
    pendingSave = () => { saveSoon.cancel(); return persist(); };
    saveSoon();
  };

  const importInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const nouveau = validerSocle(JSON.parse(await f.text()));
      if (!confirm('Remplacer le socle commun actuel par ce fichier ?')) return;
      if (pendingSave) await pendingSave();
      await saveSocle(nouveau);
      toast('Socle importé');
      route();
    } catch (err) {
      alert('Import impossible : ' + err.message);
    }
  } });
  view.replaceChildren(h('div', { class: 'section-page' },
    h('div', { class: 'status-line' }, status),
    h('p', { class: 'muted', text: 'Chaque nouvel audit part de cette liste, que vous adaptez ensuite à la crèche. Les audits déjà créés ne changent pas.' }),
    editeurGrille(socle, { estSocle: true, liste, onChange }),
    h('div', { class: 'card row-actions' },
      h('button', { type: 'button', text: 'Exporter le socle', onclick: async () => {
        const r = await shareOrDownload('socle-criteres.json', new Blob([JSON.stringify({ format: 'socle-eaje', version: 1, socle })], { type: 'application/json' }));
        if (r === 'downloaded') toast('Export prêt');
      } }),
      h('button', { type: 'button', text: 'Importer un socle (.json)', onclick: () => importInput.click() }), importInput,
      h('button', { type: 'button', class: 'danger', text: 'Revenir à la grille CNAF d’origine', onclick: async () => {
        if (!confirm('Effacer toutes vos modifications du socle commun ? Les audits existants ne changent pas.')) return;
        if (pendingSave) await pendingSave();
        await resetSocle();
        route();
      } }))));
}

// ---------- Ma liste de critères ----------
async function renderListe() {
  setBack('Retour', retourListe);
  titleEl.textContent = 'Ma liste de critères';
  const [liste, socle] = await Promise.all([loadListe(), loadSocle()]);
  const { axes } = socle;
  const compte = h('p', { class: 'muted liste-compte' });
  const lignes = h('div', { class: 'card proto-list' });
  const recherche = h('input', { type: 'search', placeholder: 'Rechercher un mot', 'aria-label': 'Rechercher', oninput: () => peindre() });
  const filtre = selectAxe(axes, '', { 'aria-label': 'Filtrer par axe', onchange: () => peindre() }, true);
  const nomAxe = (id) => { const a = axes.find((x) => x.id === id); return a ? `${a.numero}. ${a.titre}` : 'Autre axe'; };

  const formulaire = (c, onFini) => {
    const axe = selectAxe(axes, c?.axeId ?? (filtre.value || axes[0].id));
    const libelle = h('textarea', { rows: 2, required: true, maxlength: String(MAX_TEXTE), value: c?.libelle ?? '' });
    const indicateurs = h('textarea', { rows: 2, maxlength: String(MAX_TEXTE), value: c?.indicateurs ?? '', placeholder: 'Ce qui s’observe concrètement sur le terrain' });
    return h('form', { class: 'form-grid liste-form', onsubmit: async (e) => {
      e.preventDefault();
      const v = { axeId: axe.value, libelle: libelle.value.trim(), indicateurs: indicateurs.value.trim() };
      if (!v.libelle) return;
      if (existe(liste, v.libelle, c)) { alert('Ce critère est déjà dans votre liste.'); return; }
      if (c) Object.assign(c, v); else ajouterALaListe(liste, [v]);
      await saveListe(liste);
      toast(c ? 'Critère modifié' : 'Critère ajouté à la liste');
      libelle.value = ''; indicateurs.value = '';
      onFini();
    } }, h('label', {}, 'Axe', axe), h('label', {}, 'Critère', libelle), h('label', {}, 'Observation / indicateur (facultatif)', indicateurs),
      h('div', { class: 'row-actions' }, h('button', { type: 'submit', class: 'primary', text: c ? 'Enregistrer' : '+ Ajouter à ma liste' }),
        c ? h('button', { type: 'button', text: 'Annuler', onclick: onFini }) : null));
  };

  const ligne = (c) => {
    const row = h('div', { class: 'proto-row' },
      h('div', { class: 'proto-title liste-texte' }, h('strong', { text: c.libelle }),
        c.indicateurs ? h('span', { class: 'small', text: c.indicateurs }) : null,
        h('span', { class: 'muted small', text: nomAxe(c.axeId) + (c.source ? ` · Référentiel 2025 : ${c.source}` : '') })),
      h('div', { class: 'row-actions' },
        h('button', { type: 'button', text: 'Modifier', onclick: () => row.replaceChildren(formulaire(c, peindre)) }),
        h('button', { type: 'button', class: 'danger', text: 'Supprimer', onclick: async () => {
          if (!confirm('Supprimer ce critère de votre liste ? Il reste dans le socle et les audits où il est déjà utilisé.')) return;
          liste.splice(liste.indexOf(c), 1);
          await saveListe(liste);
          peindre();
        } })));
    return row;
  };

  function peindre() {
    const vus = rechercher(liste, recherche.value, filtre.value);
    compte.textContent = vus.length === liste.length ? `${liste.length} critère(s) dans la liste` : `${vus.length} sur ${liste.length} critère(s)`;
    lignes.replaceChildren(...(vus.length ? vus.map(ligne) : [h('p', { class: 'muted', text: liste.length ? 'Aucun critère ne correspond.' : 'La liste est vide pour le moment.' })]));
  }

  const axeLot = selectAxe(axes, axes[0].id);
  const lot = h('textarea', { rows: 6, required: true, placeholder: 'Un critère par ligne\nCritère | ce qui s’observe' });
  const formLot = h('form', { class: 'form-grid', id: 'liste-lot', onsubmit: async (e) => {
    e.preventDefault();
    const lus = lireLignes(lot.value, axeLot.value);
    const n = ajouterALaListe(liste, lus);
    await saveListe(liste);
    lot.value = '';
    toast(`${n} critère(s) ajouté(s)` + (n < lus.length ? `, ${lus.length - n} déjà présent(s)` : ''));
    peindre();
  } }, h('label', {}, 'Axe', axeLot), h('label', {}, 'Un critère par ligne. Pour préciser ce qui s’observe, ajoutez-le après une barre « | ».', lot),
    h('button', { type: 'submit', class: 'primary', text: 'Ajouter ces critères' }));

  const importInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const n = ajouterALaListe(liste, validerListe(JSON.parse(await f.text())));
      await saveListe(liste);
      toast(`${n} critère(s) importé(s)`);
      peindre();
    } catch (err) {
      alert('Import impossible : ' + err.message);
    }
  } });

  peindre();
  view.replaceChildren(h('div', { class: 'section-page' },
    h('p', { class: 'muted', text: 'La liste de départ reprend le référentiel national 2025 : modifiez, supprimez et complétez. Vous y choisirez ensuite les critères du socle commun et de chaque crèche. Modifier la liste ne change pas les audits existants.' }),
    h('details', { class: 'card edit-axe', id: 'liste-ajout', open: !liste.length }, h('summary', {}, h('strong', { text: 'Ajouter un critère' })), formulaire(null, peindre)),
    h('details', { class: 'card edit-axe', id: 'liste-plusieurs' }, h('summary', {}, h('strong', { text: 'Ajouter plusieurs critères d’un coup' })), formLot),
    h('div', { class: 'row' }, h('label', {}, recherche), h('label', {}, filtre)),
    compte, lignes,
    h('div', { class: 'card row-actions' },
      h('button', { type: 'button', text: 'Exporter la liste', onclick: async () => {
        const r = await shareOrDownload('liste-criteres.json', new Blob([JSON.stringify({ format: 'criteres-eaje', version: 1, criteres: liste })], { type: 'application/json' }));
        if (r === 'downloaded') toast('Export prêt');
      } }),
      h('button', { type: 'button', text: 'Importer une liste (.json)', onclick: () => importInput.click() }), importInput,
      h('button', { type: 'button', text: 'Remettre les critères de départ manquants', onclick: async () => {
        const n = ajouterALaListe(liste, await listeDepart());
        await saveListe(liste);
        toast(`${n} critère(s) remis`);
        peindre();
      } }))));
}

// ---------- Évaluation globale : axes, synthèse, rapport ----------
async function renderEvaluation(audit, tab, status, { persist, saveSoon, markDirty }) {
  const id = audit.id;
  const tabs = [...axesActifs(audit.grille).map((a) => ({ id: a.id, label: `${a.numero}. ${a.titre}` })), { id: 'synthese', label: 'Synthèse' }, { id: 'rapport', label: 'Rapport PDF' }];
  const adapter = h('a', { class: 'button adapt-link', href: `#/audit/${id}/criteres`, text: '✎ Adapter les critères' });
  const nav = h('nav', { class: 'tabs' }, tabs.map((t) => {
    const axe = audit.grille.axes.find((a) => a.id === t.id);
    let badge = null;
    if (axe) {
      const done = axe.criteres.filter((c) => audit.reponses[c.id]?.niveau != null).length;
      badge = h('span', { class: 'badge' + (done === axe.criteres.length ? ' full' : ''), text: `${done}/${axe.criteres.length}` });
    }
    return h('a', { href: `#/audit/${id}/${t.id}`, class: 'tab' + (t.id === tab ? ' active' : '') }, t.label, badge);
  }));

  let content;
  if (tab === 'synthese') content = renderSynthese(audit);
  else if (tab === 'rapport') content = renderRapport(audit, markDirty, saveSoon);
  else {
    const axe = audit.grille.axes.find((a) => a.id === tab);
    if (!axe) { location.hash = `#/audit/${id}`; return; }
    const photos = await db.photosOf(id);
    content = renderAxe(audit, axe, photos, { markDirty, persist });
  }

  const idx = tabs.findIndex((t) => t.id === tab);
  const pager = h('div', { class: 'pager' },
    idx > 0 ? h('a', { class: 'button', href: `#/audit/${id}/${tabs[idx - 1].id}`, text: '‹ Précédent' }) : h('span'),
    idx < tabs.length - 1 ? h('a', { class: 'button primary', href: `#/audit/${id}/${tabs[idx + 1].id}`, text: 'Suivant ›' }) : h('span'));

  view.replaceChildren(h('div', { class: 'audit-layout' }, nav, h('section', { class: 'audit-main' }, h('div', { class: 'eval-head' }, adapter, status), content, pager)));
}

function renderFiche(audit, markDirty) {
  const fields = audit.grille.fiche_etablissement.map((f) => {
    const common = { value: audit.fiche[f.id] ?? '', oninput: (e) => { audit.fiche[f.id] = e.target.value; markDirty(); if (f.id === 'nom_eaje') titleEl.textContent = e.target.value || 'Audit'; } };
    const input = f.type === 'texte_long' ? h('textarea', { rows: 2, ...common })
      : h('input', { type: f.type === 'entier' ? 'number' : 'text', inputmode: f.type === 'entier' ? 'numeric' : null, min: f.type === 'entier' ? '0' : null, ...common });
    return h('label', {}, f.libelle, input);
  });
  const date = h('label', {}, "Date d'audit", h('input', { type: 'date', value: audit.dateAudit, oninput: (e) => { audit.dateAudit = e.target.value; markDirty(); } }));
  return h('div', { class: 'card form-grid' }, h('h2', { text: 'Infos générales' }), date, ...fields);
}

function renderAxe(audit, axe, allPhotos, ctx) {
  const scale = audit.grille.echelle;
  const neOpt = audit.grille.option_non_evalue;
  return h('div', {},
    h('h2', { class: 'section', text: `${axe.numero}. ${axe.titre}` }),
    h('details', { class: 'legend' }, h('summary', { text: 'Rappel de l’échelle' }),
      h('ul', {}, scale.map((s) => h('li', {}, h('b', { text: s.valeur + ' ' }), s.libelle)),
        neOpt?.actif ? h('li', {}, h('b', { text: 'NE ' }), neOpt.libelle) : null)),
    axe.criteres.map((c) => critereCard(audit, c, allPhotos.filter((p) => p.critereId === c.id), ctx)));
}

function critereCard(audit, c, photos, ctx) {
  const rep = (audit.reponses[c.id] ||= { niveau: null, commentaire: '' });
  const scale = audit.grille.echelle;
  const neOpt = audit.grille.option_non_evalue;

  const levelBtns = h('div', { class: 'levels', role: 'radiogroup', 'aria-label': 'Niveau' });
  const opts = [...scale.map((s) => ({ v: s.valeur, label: String(s.valeur), title: s.libelle })),
    ...(neOpt?.actif ? [{ v: 'NE', label: 'NE', title: neOpt.libelle }] : [])];
  const paint = () => levelBtns.querySelectorAll('button').forEach((b) => {
    const on = String(rep.niveau) === b.dataset.v;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on);
  });
  opts.forEach((o) => levelBtns.append(h('button', {
    type: 'button', role: 'radio', class: `lvl lvl-${o.v}`, 'data-v': String(o.v), title: o.title, text: o.label,
    onclick: async () => {
      rep.niveau = rep.niveau === o.v ? null : o.v; // second appui = effacer
      paint();
      levelHint.textContent = currentHint();
      await ctx.persist();
      updateTabBadges(audit);
    },
  })));
  const currentHint = () => opts.find((o) => o.v === rep.niveau)?.title || 'Non noté';
  const levelHint = h('span', { class: 'level-hint muted', text: currentHint() });
  paint();

  const comment = h('textarea', {
    rows: 3, placeholder: 'Commentaires / pistes d’amélioration', value: rep.commentaire || '',
    oninput: (e) => { rep.commentaire = e.target.value; ctx.markDirty(); },
  });

  const gallery = h('div', { class: 'gallery' });
  const renderGallery = (list) => {
    gallery.replaceChildren(...list.map((p) => h('button', { type: 'button', class: 'thumb', 'aria-label': 'Voir la photo', onclick: () => openPhoto(p, list, renderGallery) },
      h('img', { src: objURL(p.blob), alt: p.legende || 'Photo' }))));
  };
  renderGallery(photos);

  const fileInput = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    for (const f of files) {
      try {
        const { blob, width, height } = await compressImage(f);
        const p = { id: uid(), auditId: audit.id, critereId: c.id, blob, width, height, legende: '', createdAt: new Date().toISOString() };
        await db.putPhoto(p);
        photos.push(p);
      } catch (err) {
        toast('Photo illisible : ' + err.message);
      }
    }
    renderGallery(photos);
    await ctx.persist();
    toast(files.length > 1 ? `${files.length} photos ajoutées` : 'Photo ajoutée');
  } });

  return h('article', { class: 'card critere', id: c.id },
    h('header', {}, h('span', { class: 'ref', text: c.id }), h('h3', { text: c.libelle })),
    h('p', { class: 'indic' }, h('span', { class: 'muted', text: 'Observation / indicateur : ' }), c.indicateurs),
    h('div', { class: 'level-row' }, levelBtns, levelHint),
    comment,
    h('div', { class: 'photo-row' }, gallery, h('button', { type: 'button', class: 'add-photo', text: '+ Photo', onclick: () => fileInput.click() }), fileInput));
}

function updateTabBadges(audit) {
  document.querySelectorAll('.tabs .tab').forEach((a) => {
    const axeId = a.getAttribute('href').split('/').pop();
    const axe = audit.grille.axes.find((x) => x.id === axeId);
    if (!axe) return;
    const done = axe.criteres.filter((c) => audit.reponses[c.id]?.niveau != null).length;
    const b = a.querySelector('.badge');
    b.textContent = `${done}/${axe.criteres.length}`;
    b.classList.toggle('full', done === axe.criteres.length);
  });
}

function openPhoto(p, list, rerender) {
  const saveLegende = debounce(() => db.putPhoto(p), 300);
  const legende = h('input', { type: 'text', placeholder: 'Légende (facultatif)', value: p.legende || '',
    oninput: (e) => { p.legende = e.target.value; saveLegende(); } });
  const close = () => {
    saveLegende.flush();
    overlay.remove();
    rerender(list);
  };
  const overlay = h('div', { class: 'overlay', onclick: (e) => { if (e.target === overlay) close(); } },
    h('div', { class: 'viewer' },
      h('img', { src: objURL(p.blob), alt: p.legende || 'Photo' }),
      legende,
      h('div', { class: 'row-actions' },
        h('button', { class: 'danger', text: 'Supprimer la photo', onclick: async () => {
          if (!confirm('Supprimer cette photo ?')) return;
          await db.deletePhoto(p.id);
          list.splice(list.indexOf(p), 1);
          overlay.remove();
          rerender(list);
        } }),
        h('button', { class: 'primary', text: 'Fermer', onclick: close }))));
  document.body.append(overlay);
}

function scorePill(n, max, big = false) {
  return h('span', { class: `score ${levelClass(n)}${big ? ' big' : ''}` },
    h('b', { text: fmtNote(n) }), h('span', { class: 'max', text: ` /${max}` }));
}

function renderSynthese(audit) {
  const p = progress(audit);
  const max = scaleMax(audit);
  const g = globalStats(audit);
  const scale = audit.grille.echelle;

  const legend = h('div', { class: 'color-legend' }, scale.map((e) =>
    h('span', {}, h('i', { class: `dot c-${e.valeur}` }), `${e.valeur} ${e.libelle}`)));

  const head = h('div', { class: 'card synth-head' },
    h('div', {}, h('div', { class: 'muted', text: 'Note globale' }), scorePill(g.moyenne, max, true)),
    h('div', { class: 'synth-meta' },
      h('p', { text: `${p.done} critères renseignés sur ${p.total}.` }),
      h('div', { class: 'bar' }, h('div', { style: `width:${pourcent(p)}%` })),
      legend));

  const axes = axesActifs(audit.grille).map((axe) => {
    const s = axeStats(audit, axe);
    const chips = axe.criteres.map((c) => {
      const n = audit.reponses[c.id]?.niveau;
      const cls = n === 'NE' ? 'c-ne' : typeof n === 'number' ? `c-${n}` : 'c-none';
      return h('a', { class: `crit-chip ${cls}`, href: `#/audit/${audit.id}/${axe.id}`, title: c.libelle },
        h('span', { class: 'chip-note', text: n == null ? '·' : String(n) }),
        h('span', { class: 'chip-label', text: `${c.id} ${c.libelle}` }));
    });
    return h('div', { class: `card axe-synth ${levelClass(s.moyenne)}` },
      h('div', { class: 'axe-synth-head' },
        h('h3', { text: `${axe.numero}. ${axe.titre}` }),
        scorePill(s.moyenne, max)),
      h('div', { class: 'gauge' }, h('div', { class: levelClass(s.moyenne), style: `width:${s.moyenne == null ? 0 : (100 * s.moyenne) / max}%` })),
      h('p', { class: 'muted small', text: `${s.notes + s.ne}/${s.total} renseignés${s.ne ? ` · ${s.ne} non observé${s.ne > 1 ? 's' : ''}` : ''}` }),
      h('div', { class: 'chips' }, chips));
  });

  return h('div', {},
    h('h2', { class: 'section', text: 'Synthèse' }),
    head,
    h('div', { class: 'axes-grid' }, axes),
    h('a', { class: 'button primary', href: `#/audit/${audit.id}/rapport`, text: 'Préparer le rapport PDF ›' }));
}

// ---------- Paramètres du rapport (logo, consultante) ----------
async function settingsCard() {
  const st = await loadSettings();
  // Un délai par paramètre : sinon, deux champs modifiés coup sur coup n'enregistrent que le dernier.
  const savers = {};
  const save = (k, v) => (savers[k] ||= debounce((val) => db.setSetting(k, val).then(() => toast('Paramètre enregistré')), 600))(v);
  const logoBox = h('div', { class: 'logo-box' });
  const paintLogo = (dataURL) => logoBox.replaceChildren(dataURL
    ? h('img', { src: dataURL, alt: 'Logo' })
    : h('span', { class: 'muted small', text: 'Aucun logo' }));
  paintLogo(st.logo);
  const logoInput = h('input', { type: 'file', accept: 'image/png,image/jpeg', hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    const dataURL = await resizeLogo(f);
    await db.setSetting('logo', dataURL);
    paintLogo(dataURL);
    toast('Logo enregistré');
  } });
  return h('details', { class: 'card settings' },
    h('summary', {}, h('strong', { text: 'Paramètres du rapport' }), h('span', { class: 'muted small', text: ' · logo, consultante, service IA' })),
    h('div', { class: 'form-grid' },
      h('label', {}, 'Nom de la consultante', h('input', { type: 'text', value: st.consultante, placeholder: 'Prénom Nom', oninput: (e) => save('consultante', e.target.value) })),
      h('label', {}, 'Structure / activité (facultatif)', h('input', { type: 'text', value: st.structure, placeholder: 'Ex. : Conseil qualité petite enfance', oninput: (e) => save('structure', e.target.value) })),
      h('label', {}, 'Adresse du service IA', h('input', { type: 'url', value: st.iaUrl, placeholder: 'https://audit-eaje-ia.xxx.workers.dev', oninput: (e) => save('iaUrl', e.target.value.trim()) })),
      h('label', {}, "Code d'accès au service IA", h('input', { type: 'password', value: st.iaCode, autocomplete: 'off', oninput: (e) => save('iaCode', e.target.value.trim()) })),
      h('div', {}, h('div', { class: 'muted small', text: 'Logo (PNG ou JPEG, affiché en couverture du rapport)' }),
        h('div', { class: 'row' }, logoBox,
          h('button', { type: 'button', text: 'Choisir un logo', onclick: () => logoInput.click() }),
          h('button', { type: 'button', class: 'danger', text: 'Retirer', onclick: async () => { await db.setSetting('logo', null); paintLogo(null); } }),
          logoInput))));
}

async function resizeLogo(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}

// ---------- Onglet Rapport ----------
function renderRapport(audit, markDirty, saveSoon) {
  audit.rapport ||= { synthese: '', recommandations: '' };
  const p = progress(audit);
  const areas = {};
  const area = (key, label, placeholder, rows) => h('label', {}, label, areas[key] = h('textarea', {
    rows, placeholder, value: audit.rapport[key] || '',
    oninput: (e) => { audit.rapport[key] = e.target.value; markDirty(); },
  }));
  const btn = boutonPdf('Générer le rapport PDF', 'Rapport généré', () => { saveSoon.flush(); return buildReport(audit.id); });
  const iaStatus = h('p', { class: 'muted small ia-status' });
  const iaBtn = h('button', { type: 'button', class: 'ia-btn', text: '✦ Rédiger avec l’IA', onclick: async () => {
    const st = await loadSettings();
    if (!st.iaUrl || !st.iaCode) { alert('Renseignez l’adresse et le code du service IA dans « Paramètres du rapport », sur l’accueil.'); return; }
    if (!navigator.onLine) { alert('La rédaction par l’IA demande une connexion Internet.'); return; }
    if ((audit.rapport.synthese || audit.rapport.recommandations) && !confirm('Remplacer la synthèse et les recommandations actuelles par une proposition de l’IA ?')) return;
    iaBtn.disabled = true; iaBtn.textContent = 'Rédaction en cours… (jusqu’à 1 minute)';
    iaStatus.textContent = '';
    try {
      const out = await requestAiDraft(audit, st);
      audit.rapport.synthese = out.synthese; audit.rapport.recommandations = out.recommandations;
      areas.synthese.value = out.synthese; areas.recommandations.value = out.recommandations;
      markDirty(); saveSoon.flush();
      iaStatus.textContent = 'Proposition de l’IA insérée. Relisez et corrigez avant de générer le rapport.';
    } catch (err) {
      iaStatus.textContent = 'Échec : ' + err.message;
    } finally {
      iaBtn.disabled = false; iaBtn.textContent = '✦ Rédiger avec l’IA';
    }
  } });
  return h('div', {},
    h('h2', { class: 'section', text: 'Rapport PDF' }),
    p.done < p.total ? h('p', { class: 'card warn', text: `Attention : ${p.total - p.done} critère(s) ne sont pas encore notés. Ils apparaîtront « non renseignés » dans le rapport.` }) : null,
    h('div', { class: 'card form-grid' },
      h('p', { class: 'muted small', text: 'Ces deux textes apparaissent dans le rapport, après les résultats. Laissez-les vides pour un rapport sans synthèse rédigée.' }),
      h('div', { class: 'row ia-row' }, iaBtn, h('span', { class: 'muted small', text: 'En ligne uniquement. Envoie les notes et commentaires (sans nom de crèche, adresse ni photos).' })),
      iaStatus,
      area('synthese', 'Synthèse générale', 'Impression d’ensemble, éléments marquants de la visite…', 8),
      area('recommandations', 'Recommandations et plan d’actions', 'Actions prioritaires, échéances, accompagnement proposé…', 8)),
    h('div', { class: 'card' },
      h('p', { class: 'muted small', text: 'Le rapport contient : couverture (avec logo), présentation de l’établissement, notes par axe, points forts et marges de progression, synthèse, puis le détail de chaque critère avec commentaires et photos. Il est généré sur l’iPad, sans connexion.' }),
      btn));
}

// Envoie au service IA les notes et commentaires seulement : ni fiche établissement, ni photos.
async function requestAiDraft(audit, st) {
  const payload = {
    axes: axesActifs(audit.grille).map((a) => ({
      numero: a.numero, titre: a.titre,
      criteres: a.criteres.map((c) => ({
        id: c.id, libelle: c.libelle, indicateurs: c.indicateurs,
        niveau: audit.reponses[c.id]?.niveau ?? null,
        commentaire: audit.reponses[c.id]?.commentaire || '',
      })),
    })),
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 150000);
  let res;
  try {
    res = await fetch(st.iaUrl.replace(/\/+$/, '') + '/synthese', {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'X-Access-Code': st.iaCode },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    throw new Error(err.name === 'AbortError' ? 'délai dépassé' : 'service IA injoignable');
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `erreur ${res.status}`);
  return data;
}
