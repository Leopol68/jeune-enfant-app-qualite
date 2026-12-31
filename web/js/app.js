import { db, loadSettings, requestPersistence } from './db.js';
import { enregistrerBientot, fmtDate, h, pluriel, terminerEnregistrement, toast, uid } from './util.js';
import { actifs, choisir, classe, loadGrille, loadStructure } from './grille.js';
import { avancement } from './notes.js';
import { ecranChoix, ecranGrille } from './choix.js';
import { ecranVisite, premierMomentAFaire } from './visite.js';
import { ecranBilan } from './bilan.js';
import { restaurer, sauvegarder } from './sauvegarde.js';

const vue = document.getElementById('view');
const titre = document.getElementById('title');
const retour = document.getElementById('btn-back');
let urls = new Map(), retourListe = '#/', passage = 0;

if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
requestPersistence();
const reseau = () => { document.getElementById('net').hidden = navigator.onLine; };
reseau();
window.addEventListener('online', reseau);
window.addEventListener('offline', reseau);
window.addEventListener('pagehide', terminerEnregistrement);
document.addEventListener('visibilitychange', () => { if (document.hidden) terminerEnregistrement(); });
window.addEventListener('hashchange', () => ouvrir());
ouvrir();

function entete(texte, vers) {
  titre.textContent = texte;
  retour.hidden = !vers;
  if (vers) retour.href = vers;
}

async function ouvrir(garderPosition) {
  const moi = ++passage; // un écran demandé entre-temps l'emporte
  try {
    await terminerEnregistrement();
    document.querySelectorAll('dialog').forEach((d) => d.close());
    const [page, ...p] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    const y = window.scrollY, anciennes = urls;
    urls = new Map();
    const contenu = await (page === 'audit' ? unAudit(...p) : page === 'grille' ? maGrille() : page === 'reglages' ? reglages() : liste(page === 'creche' ? { id: p[0], nom: p[1], ville: p[2] } : null));
    if (moi !== passage) return;
    if (contenu) vue.replaceChildren(contenu);
    anciennes.forEach((u) => URL.revokeObjectURL(u));
    const cible = page === 'audit' && !garderPosition && p[2] && document.getElementById(`c${p[2]}`);
    if (cible) cible.scrollIntoView({ block: 'center' }); else window.scrollTo(0, garderPosition ? y : 0);
    document.querySelector('.moments [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  } catch (err) {
    console.error(err);
    vue.replaceChildren(h('p', { class: 'erreur', text: 'Erreur : ' + err.message }));
  }
}
const urlPhoto = (p) => { if (!urls.has(p.id)) urls.set(p.id, URL.createObjectURL(p.blob)); return urls.get(p.id); };

// ---------- Liste des audits, de toutes les crèches ou d'une seule ----------
const memeNom = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

async function liste(creche) {
  retourListe = creche ? location.hash : '#/';
  entete(creche ? `Audits : ${creche.nom}` : 'Mes audits', creche ? '#/' : null);
  const tous = (await db.listAudits()).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const deLaCreche = (nom) => tous.filter((a) => (creche && a.crecheId ? a.crecheId === creche.id : memeNom(a.creche, nom)));
  const audits = creche ? deLaCreche(creche.nom) : tous, derniere = await db.getSetting('derniereSauvegarde');

  const nom = h('input', { type: 'text', id: 'nom', required: true, maxlength: '80', list: 'creches', autocomplete: 'off', oninput: () => proposer() });
  const jour = new Date(), date = h('input', { type: 'date', id: 'date', required: true, value: new Date(jour - jour.getTimezoneOffset() * 6e4).toISOString().slice(0, 10) });
  const reprise = h('input', { type: 'checkbox', checked: true }), ligneReprise = h('label', { class: 'coche' }, reprise, h('span', {}));
  const precedent = () => deLaCreche(creche?.nom ?? nom.value)[0];
  const proposer = () => {
    const p = precedent();
    ligneReprise.hidden = !p;
    if (p) ligneReprise.lastChild.textContent = `Reprendre les critères de l’audit du ${fmtDate(p.date)}`;
  };
  proposer();
  const formulaire = h('form', { class: 'carte nouveau', onsubmit: async (e) => {
    e.preventDefault();
    const p = precedent(), n = (creche?.nom ?? nom.value).trim(), now = new Date().toISOString();
    if (!n) return;
    const audit = { id: uid(), crecheId: creche?.id ?? p?.crecheId ?? null, creche: n, date: date.value, createdAt: now, updatedAt: now,
      fiche: p ? { ...p.fiche } : { gestionnaire: '', adresse: creche?.ville ?? '', places: '', salaries: '' },
      criteres: p && reprise.checked ? structuredClone(p.criteres) : [], reponses: {}, synthese: '', actions: '' };
    if (!audit.criteres.length) (await loadGrille()).filter((c) => c.essentiel && classe(c)).forEach((c) => choisir(audit, c, true));
    await db.putAudit(audit);
    location.hash = `#/audit/${audit.id}/criteres`;
  } }, h('h2', { text: 'Nouvel audit' }), h('div', { class: 'rang' }, creche ? null : h('label', {}, 'Crèche', nom, h('datalist', { id: 'creches' }, [...new Set(tous.map((a) => a.creche))].map((x) => h('option', { value: x })))),
    h('label', {}, 'Date de la visite', date), h('button', { type: 'submit', class: 'primaire', text: 'Choisir les critères' })), ligneReprise);

  const fichier = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try { if (await restaurer(f)) await ouvrir(); } catch (err) { alert(err.message); }
  } });
  return h('div', { class: 'page' }, formulaire,
    audits.length ? h('ul', { class: 'audits' }, audits.map((a) => {
      const { fait, total } = avancement(a);
      return h('li', {}, h('a', { class: 'carte', href: `#/audit/${a.id}` }, h('h3', { text: a.creche }), h('p', { class: 'doux', text: fmtDate(a.date) }),
        h('div', { class: 'jauge' }, h('i', { style: `width:${total ? (100 * fait) / total : 0}%` })), h('p', { text: fait === total ? 'Visite complète' : `${fait} critères notés sur ${total}` })));
    })) : h('p', { class: 'doux', text: creche ? 'Aucun audit pour cette crèche.' : 'Vos audits s’afficheront ici.' }),
    creche ? null : h('nav', { class: 'raccourcis', 'aria-label': 'Réglages' },
      h('a', { class: 'carte', href: '#/grille' }, h('b', { text: 'Ma grille' }), h('span', { class: 'doux', text: `${pluriel((await loadGrille()).length, 'critère')}, où choisir pour chaque audit` })),
      h('a', { class: 'carte', href: '#/reglages' }, h('b', { text: 'Réglages du rapport' }), h('span', { class: 'doux', text: 'Votre nom, votre logo, le service IA' }))),
    creche ? null : h('section', { class: 'carte sauvegarde' }, h('div', {}, h('b', { text: 'Sauvegarde' }), h('p', { class: 'doux', text: `Tout reste sur cet appareil. ${derniere ? `Dernière sauvegarde le ${fmtDate(derniere)}.` : 'Aucune sauvegarde pour l’instant.'}` })),
      h('div', { class: 'actions' }, h('button', { type: 'button', text: 'Sauvegarder tout', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { if (await sauvegarder()) await ouvrir(true); } catch (err) { alert('Sauvegarde impossible : ' + err.message); } b.disabled = false; } }),
        h('button', { type: 'button', class: 'texte', text: 'Restaurer', onclick: () => fichier.click() }), fichier)));
}

// ---------- Un audit : la visite, puis le bilan ----------
async function unAudit(id, partie) {
  const [audit, structure] = await Promise.all([db.getAudit(id), loadStructure()]);
  if (!audit) { location.replace('#/'); return null; }
  entete(audit.creche, retourListe);
  const sauver = async () => { audit.updatedAt = new Date().toISOString(); await db.putAudit(audit); };
  if (partie === 'criteres' || !actifs(audit).length) return ecranChoix(audit, structure, { sauver });
  const bilan = partie === 'bilan', moment = structure.moments.find((m) => m.id === partie && actifs(audit).some((c) => c.moment === m.id)) ?? premierMomentAFaire(audit, structure.moments);
  const onglets = h('nav', { class: 'onglets', 'aria-label': 'Audit' },
    h('a', { href: `#/audit/${id}`, 'aria-current': bilan ? null : 'page', text: 'Visite' }), h('a', { href: `#/audit/${id}/bilan`, 'aria-current': bilan ? 'page' : null, text: 'Bilan et rapport' }));
  return h('div', {}, onglets, bilan ? ecranBilan(audit, structure, { sauver, retourListe }) : await ecranVisite(audit, moment, structure, { sauver, urlPhoto, recharger: () => ouvrir(true) }));
}

const maGrille = () => { entete('Ma grille', '#/'); return ecranGrille(); };

// ---------- Réglages du rapport ----------
async function reglages() {
  entete('Réglages du rapport', '#/');
  const st = await loadSettings();
  const champ = (cle, label, props) => h('label', {}, label, h('input', { type: 'text', value: st[cle], autocomplete: 'off', ...props, oninput: (e) => { st[cle] = e.target.value.trim(); enregistrerBientot(() => Promise.all(['consultante', 'structure', 'iaUrl', 'iaCode'].map((k) => db.setSetting(k, st[k]))), 'reglages'); } }));
  const cadre = h('div', { class: 'logo' }), peindre = (src) => cadre.replaceChildren(src ? h('img', { src, alt: 'Logo' }) : h('span', { class: 'doux', text: 'Aucun logo' }));
  peindre(st.logo);
  const fichier = h('input', { type: 'file', accept: 'image/png,image/jpeg', hidden: true, onchange: async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try { const src = await reduireLogo(f); await db.setSetting('logo', src); peindre(src); toast('Logo enregistré'); } catch { alert('Cette image n’est pas lisible.'); }
  } });
  return h('div', { class: 'page' },
    h('section', { class: 'carte champs' }, h('h2', { text: 'Couverture du rapport' }), champ('consultante', 'Votre nom'), champ('structure', 'Votre activité (facultatif)', { placeholder: 'Conseil qualité petite enfance' }),
      h('div', { class: 'actions' }, cadre, h('button', { type: 'button', text: 'Choisir un logo', onclick: () => fichier.click() }), h('button', { type: 'button', class: 'texte', text: 'Retirer', onclick: async () => { await db.setSetting('logo', ''); peindre(''); } }), fichier)),
    h('section', { class: 'carte champs' }, h('h2', { text: 'Service IA' }), champ('iaUrl', 'Adresse', { type: 'url', placeholder: 'https://…workers.dev' }), champ('iaCode', 'Code d’accès', { type: 'password' })));
}

async function reduireLogo(fichier) {
  const img = await createImageBitmap(fichier), k = Math.min(1, 600 / Math.max(img.width, img.height));
  const c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
