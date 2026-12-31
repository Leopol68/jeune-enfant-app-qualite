// Espace d'Edith et des administrateurs. Ce fichier n'est servi qu'aux comptes administrateurs.
import { afficher, aller, api, bulle, confirmer, dateFr, etat, fenetre, html, ico, jourLocal, mascotte3d, message, pluriel, route, sansComptes, encadree, vignette } from '../js/outils.js';
import { NIVEAUX, vueSuivi } from '../js/suivi.js';
import { ecranPersonnes } from '../js/personnes.js';
import { ecranProtocolesGestion } from '../js/protocoles.js';
import { ecranActions, rattacher, vueARattacher } from '../js/actions.js';
import { ecranControle } from '../js/controle.js';
import { ecranFamilles } from '../js/familles.js';
import { ecranProjet } from '../js/projet.js';
import { ecranStock } from '../js/stock.js';
import { ecranHygiene } from '../js/hygiene.js';
import { sortir } from '../js/app.js';

const ESPECES = { castor: ['Castor', '#9a5b34'], ours: ['Ours', '#b77b46'], lapin: ['Lapin', '#cfc4bb'], renard: ['Renard', '#e0752d'], panda: ['Panda', '#f7f4ee'] };
const ACCESSOIRES = { aucun: 'Rien', foulard: 'Foulard', noeud: 'Nœud', casquette: 'Casquette', chantier: 'Casque de chantier' };
const TEINTES = ['#ec7f37', '#2f8f78', '#f2b632', '#d8574a', '#4f7fc0', '#a86bb0'], PELAGES = ['#9a5b34', '#b77b46', '#6f4a36', '#cfc4bb', '#e0752d', '#8d8f94', '#f7f4ee'];
const INITIALE = { espece: 'castor', nom: 'Gaston', couleur: '#9a5b34', accessoire: 'foulard', teinte: '#ec7f37' };

export async function ouvrirAdmin(appli) {
  const [r, id, onglet] = route(), actif = r === 'contenus' || (r === 'acces' && !sansComptes()) ? r : 'creches';
  afficher(appli, html`<div class="cadre admin"><nav class="menu" aria-label="Menu"><a class="marque" href="#creches"><span>Espace d’Edith</span></a>
      ${[['creches', 'maison', 'Mes crèches'], ['contenus', 'dossier', 'Contenus'], ...(sansComptes() ? [] : [['acces', 'cle', 'Accès']])].map(([x, i, t]) => html`<a class="onglet" href="#${x}" ${x === actif ? html`aria-current="page"` : ''}>${ico(i)}<span>${t}</span></a>`)}
      ${encadree() ? html`<button class="onglet" data-a="audits">${ico('audit')}<span>Mes audits</span></button>` : html`<a class="onglet" href="${sansComptes() ? 'audits/' : '/audits/'}">${ico('audit')}<span>Mes audits</span></a>`}
      ${sansComptes() ? '' : html`<button class="onglet sortie" data-a="sortir">${ico('sortir')}<span>${etat.moi.compte.prenom}, quitter</span></button>`}</nav>
    <main id="page"><p class="chargement">Un instant…</p></main></div>`, {
    sortir, audits: () => message('Dans la vraie appli, ce bouton ouvre votre outil d’audit actuel, avec toutes ses fonctions.') });
  const page = appli.querySelector('#page');
  if (r === 'nouvelle') return nouvelle(page);
  if (r === 'creche' && id) return creche(page, id, onglet || 'suivi');
  return { creches, contenus, acces }[actif](page);
}

// ---------- Tableau des crèches ----------
function aFaire(k) {
  const e = k.etat;
  if (k.terminee || !k.actif) return ['Location terminée', ''];
  if (k.questions) return [`${pluriel(k.questions, 'question')} de l’équipe`, 'questions'];
  if (k.plan.a_verifier) return [`${pluriel(k.plan.a_verifier, 'action')} à partager avec l’équipe`, 'actions'];
  if (!k.membres && !sansComptes()) return ['Créer l’accès de la directrice', 'equipe'];
  if (!e) return ['Lancer un parcours', 'suivi'];
  if (e.observe < e.criteres && e.semaine <= 2) return [`Observation de départ : ${e.observe} sur ${e.criteres}`, 'observer'];
  if (e.semaine >= e.semaines && e.observeFin < e.criteres) return [`Observation de fin : ${e.observeFin} sur ${e.criteres}`, 'observer'];
  return [null, ''];
}
async function creches(page) {
  const { creches: l } = await api('GET', 'admin/creches');
  afficher(page, html`<header class="titre avec-action"><div><h1>Mes crèches</h1>${l.length ? html`<p>${pluriel(l.filter((k) => k.actif && !k.terminee).length, 'crèche accompagnée', 'crèches accompagnées')}</p>` : ''}</div><a class="bouton" href="#nouvelle">${ico('plus')} Nouvelle crèche</a></header>
    ${vueARattacher(l)}${l.length ? html`<ul class="creches">${l.map((k) => { const [t, o] = aFaire(k), e = k.etat; return html`<li class="${k.actif && !k.terminee ? '' : 'finie'}"><a href="#creche.${k.id}">${vignette(k.mascotte)}<h2>${k.nom}</h2><p>${[k.ville, pluriel(k.membres, 'personne')].filter(Boolean).join(', ')}</p>
        ${e ? html`<div class="jauge"><i style="width:${Math.max(2, e.part * 100)}%"></i></div><p><b>${e.semaine > e.semaines ? 'Parcours terminé' : e.semaine < 1 ? 'Démarre bientôt' : `Semaine ${e.semaine} sur ${e.semaines}`}</b>, ${e.titre}</p>` : html`<p>Pas encore de parcours</p>`}${k.plan.total ? html`<p>Plan d’actions : ${pluriel(k.plan.total, 'action')}${k.plan.retard ? html`, <b class="en-retard">${k.plan.retard} en retard</b>` : ''}</p>` : ''}</a>
        ${t ? html`<a class="a-faire" href="#creche.${k.id}.${o}">${t} ${o ? ico('suite') : ''}</a>` : html`<span class="a-faire ok">Rien à faire pour l’instant</span>`}</li>`; })}</ul>`
      : bulle(INITIALE, html`<p>Bienvenue dans votre espace. Commencez par créer une crèche et choisir sa mascotte.</p>`)}`, { rattacher });
}

// ---------- Mascotte sur mesure ----------
async function atelier(zone, config, change) {
  const c = { ...INITIALE, ...config }; let m;
  const pastilles = (cle, l) => l.map((x) => html`<button type="button" class="pastille" style="--c:${x}" data-a="regle" data-k="${cle}" data-v="${x}" aria-label="Couleur ${x}" aria-pressed="${c[cle] === x}"></button>`);
  const reglages = () => html`<h3>Animal</h3><div class="puces">${Object.entries(ESPECES).map(([v, [t]]) => html`<button type="button" data-a="regle" data-k="espece" data-v="${v}" aria-pressed="${c.espece === v}">${t}</button>`)}</div>
    <h3>Pelage</h3><div class="pastilles">${pastilles('couleur', PELAGES)}</div><h3>Accessoire</h3><div class="puces">${Object.entries(ACCESSOIRES).map(([v, t]) => html`<button type="button" data-a="regle" data-k="accessoire" data-v="${v}" aria-pressed="${c.accessoire === v}">${t}</button>`)}</div>
    ${c.accessoire === 'aucun' ? '' : html`<h3>Couleur de l’accessoire</h3><div class="pastilles">${pastilles('teinte', TEINTES)}</div>`}`;
  zone.innerHTML = '<div class="atelier"><div class="scene"><canvas></canvas></div><div class="reglages"></div></div>';
  const r = zone.querySelector('.reglages'); afficher(r, reglages());
  const regle = ({ k, v }) => { c[k] = v; if (k === 'espece') c.couleur = ESPECES[v][1]; afficher(r, reglages()); m?.changer(c); m?.jouer('saluer'); change({ ...c }); };
  mascotte3d(zone.querySelector('canvas'), c, { decor: true }).then((x) => { m = x; m?.progres(0.6); m?.jouer('saluer'); });
  return regle;
}
function nouvelle(page) {
  let m = { ...INITIALE }, regle;
  afficher(page, html`<header class="titre"><a class="texte" href="#creches">${ico('retour')} Mes crèches</a><h1>Nouvelle crèche</h1></header><form data-f="creer"><div class="bloc deux"><div><label for="nom">Nom de la crèche</label><input id="nom" name="nom" required maxlength="80" placeholder="Les Ptits castors"></div><div><label for="ville">Ville (facultatif)</label><input id="ville" name="ville" maxlength="80"></div></div>
    <div class="bloc"><h2>Sa mascotte</h2><label for="mn">Prénom de la mascotte</label><input id="mn" name="mascotte" required maxlength="30" value="Gaston"><div id="zone"></div></div><button class="bouton grand">Créer la crèche</button></form>`, {
    regle: (d) => regle(d), creer: async (f) => { const { id } = await api('POST', 'admin/creches', { nom: f.nom, ville: f.ville, mascotte: { ...m, nom: f.mascotte } }); if (sansComptes()) { message('Crèche créée.'); aller(`creche.${id}.suivi`); } else { message('Crèche créée. Ajoutez maintenant l’équipe.'); aller(`creche.${id}.equipe`); } },
  });
  atelier(page.querySelector('#zone'), m, (x) => { m = x; }).then((f) => { regle = f; });
}

// ---------- Une crèche ----------
// Observer s'ouvre depuis Suivi, Mascotte depuis Réglages : le menu garde ce qui sert à chaque visite.
const CACHES = { observer: 'suivi', mascotte: 'reglages' };
const ONGLETS = { suivi: 'Suivi', observer: 'Observer', audits: 'Audits', actions: 'Actions', familles: 'Familles', protocoles: 'Protocoles', controle: 'Dossier PMI', projet: 'Projet', questions: 'Questions', equipe: 'Équipe', stocks: 'Stocks', hygiene: 'Nettoyage', mascotte: 'Mascotte', reglages: 'Réglages' };
async function creche(page, id, onglet) {
  const base = `admin/creches/${id}`, d = await api('GET', base), k = d.creche, recharger = () => creche(page, id, onglet);
  const o = ONGLETS[onglet] && onglet !== 'audits' && !(onglet === 'equipe' && sansComptes()) ? onglet : 'suivi';
  const tete = html`<header class="titre creche-tete">${vignette(k.mascotte)}<div><a class="texte" href="#creches">${ico('retour')} Mes crèches</a><h1>${k.nom}</h1></div></header>
    <nav class="sous-menu" aria-label="Crèche">${Object.entries(ONGLETS).filter(([x]) => !CACHES[x] && (x !== 'equipe' || !sansComptes())).map(([x, t]) => (x !== 'audits' ? html`<a href="#creche.${id}.${x}" ${x === (CACHES[o] ?? o) ? html`aria-current="page"` : ''}>${t}</a>` : encadree() ? '' : html`<a href="${sansComptes() ? 'audits/' : '/audits/'}#/creche/${[k.id, k.nom, k.ville].map(encodeURIComponent).join('/')}">${t}</a>`))}</nav><div id="vue"></div>`;
  const montrer = (c, a = {}) => { afficher(page, tete, a); afficher(page.querySelector('#vue'), c, a); page.querySelector('.sous-menu [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); };

  if (o === 'suivi') {
    const { contenus: l } = await api('GET', 'admin/contenus'), parcours = l.filter((c) => c.type === 'parcours'), p = d.suivi.programme;
    return montrer(html`${p ? html`<a class="etat-jour" href="#creche.${id}.observer">${ico('audit')}<span><b>Noter ce que j’observe</b><small>Au départ et à la fin du parcours</small></span>${ico('suite')}</a>` : ''}${vueSuivi(d.suivi, k.mascotte, 'admin')}<section class="bloc"><h2>${p ? 'Parcours et objectifs' : 'Lancer un parcours'}</h2>
      ${parcours.length ? html`<form data-f="lancer"><div class="deux"><div><label for="par">Parcours</label><select id="par" name="parcours">${parcours.map((c) => html`<option value="${c.id}" ${p?.parcours.id === c.id ? html`selected` : ''}>${c.titre}</option>`)}</select></div><div><label for="deb">Premier jour</label><input id="deb" type="date" name="debut" value="${p?.debut ?? jourLocal()}" required></div></div>
        <fieldset class="simple"><legend>Objectifs convenus avec l’équipe, trois au plus</legend>${[0, 1, 2].map((i) => html`<input name="o${i}" maxlength="200" aria-label="Objectif ${i + 1}" value="${p?.objectifs[i] ?? ''}">`)}</fieldset><button class="bouton">${p ? 'Enregistrer' : 'Lancer le parcours'}</button></form>` : html`<p>Aucun parcours dans vos contenus.</p><a class="bouton" href="#contenus">Importer un parcours</a>`}</section>`, {
      lancer: async (f) => { await api('PUT', `${base}/programme`, { parcours: f.parcours, debut: f.debut, objectifs: [f.o0, f.o1, f.o2] }); message(p ? 'Enregistré.' : 'Parcours lancé.'); await recharger(); },
    });
  }
  if (o === 'observer') {
    const p = d.suivi.programme; if (!p) return montrer(bulle(k.mascotte, html`<p>Lancez d’abord un parcours dans l’onglet Suivi.</p>`));
    const moment = page.moment ?? (p.semaine >= p.parcours.semaines ? 'fin' : 'debut'), obs = d.suivi.observations[moment];
    return montrer(html`<section class="bloc"><div class="puces" role="group" aria-label="Moment">${[['debut', 'Au départ'], ['fin', 'À la fin']].map(([v, t]) => html`<button data-a="moment" data-v="${v}" aria-pressed="${moment === v}">${t}</button>`)}</div><p class="note">Ce que vous voyez pendant un repas entier. La direction voit ces niveaux, à côté de la moyenne de l’équipe.</p>
      <ul class="observer">${p.parcours.criteres.map((c) => html`<li><b>${c.libelle}</b>${c.repere ? html`<small>${c.repere}</small>` : ''}<div class="niveaux ligne">${NIVEAUX.map((t, i) => html`<button data-a="noter" data-c3="${c.id}" data-v="${i + 1}" aria-pressed="${obs[c.id] === i + 1}">${t}</button>`)}</div></li>`)}</ul></section>`, {
      moment: ({ v }) => { page.moment = v; return recharger(); },
      noter: async ({ c3, v }, b) => { const n = obs[c3] === +v ? null : +v; await api('PUT', `${base}/observations`, { moment, critere: c3, niveau: n }); if (n) obs[c3] = n; else delete obs[c3]; b.parentNode.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b && n != null)); },
    });
  }
  if (o === 'equipe') { montrer(html`<div id="personnes"></div>`, {}); return ecranPersonnes(page.querySelector('#personnes'), { base, creche: k, admin: true }); }
  const outil = { actions: ecranActions, familles: ecranFamilles, protocoles: ecranProtocolesGestion, controle: ecranControle, projet: ecranProjet }[o];
  if (outil) {
    const lien = (x) => `creche.${id}.${x}`, toutes = o === 'actions' ? (await api('GET', 'admin/creches')).creches : [];
    montrer('');
    return outil(page.querySelector('#vue'), { base, totaux: `${base}/protocoles`, role: 'admin', id, toutes, creche: k.nom, mascotte: k.mascotte, liens: { ...Object.fromEntries(['actions', 'familles', 'protocoles', 'projet', 'hygiene', 'stocks'].map((x) => [x, lien(x)])), equipe: lien('suivi'), audit: lien('actions') } });
  }
  if (o === 'questions') {
    const { questions: l } = await api('GET', `${base}/questions`);
    return montrer(l.length ? html`<ul class="questions">${l.map((q) => html`<li class="bloc"><p><b>${q.prenom}</b>, le ${dateFr(q.le.slice(0, 10))}</p><p class="retenir">${q.texte}</p>${q.reponse ? html`<p class="reponse">${q.reponse}</p>` : html`<form data-f="repondre" data-id="${q.id}"><label for="r${q.id}">Votre réponse</label><textarea id="r${q.id}" name="reponse" rows="3" maxlength="2000" required placeholder="Une piste, une fiche à relire, ou « on en parle à ma prochaine visite »"></textarea><button class="bouton">Répondre à ${q.prenom}</button></form>`}</li>`)}</ul>`
      : bulle(k.mascotte, html`<p>Aucune question pour l’instant. L’équipe peut vous en envoyer depuis « Savoir-faire ».</p>`), {
      repondre: async ({ reponse }, f) => { await api('PUT', `${base}/questions/${f.dataset.id}`, { reponse }); message('Réponse envoyée.'); await recharger(); },
    });
  }
  if (o === 'stocks' || o === 'hygiene') {
    montrer(''); const ctx = { base, creche: k.nom, gere: true, mascotte: k.mascotte, lecture: false, signer: false };
    return o === 'stocks' ? ecranStock(page.querySelector('#vue'), ctx) : ecranHygiene(page.querySelector('#vue'), ctx);
  }
  if (o === 'mascotte') {
    let m = k.mascotte, regle;
    montrer(html`<form class="bloc" data-f="garder"><label for="mn">Prénom de la mascotte</label><input id="mn" name="nom" required maxlength="30" value="${m.nom}"><div id="zone"></div><button class="bouton">Enregistrer la mascotte</button></form>`, {
      regle: (x) => regle(x), garder: async ({ nom }) => { await api('PATCH', base, { mascotte: { ...m, nom } }); message('Mascotte enregistrée.'); page.querySelectorAll('canvas').length && aller(`creche.${id}.suivi`); } });
    regle = await atelier(page.querySelector('#zone'), m, (x) => { m = x; }); return;
  }
  montrer(html`<form class="bloc" data-f="garder"><h2>Fiche</h2><div class="deux"><div><label for="nom">Nom</label><input id="nom" name="nom" value="${k.nom}" required maxlength="80"></div><div><label for="ville">Ville</label><input id="ville" name="ville" value="${k.ville}" maxlength="80"></div></div>
      <label for="fin">Dernier jour de location</label><input id="fin" type="date" name="fin" value="${k.fin ?? ''}"><p class="note">Le lendemain, l’accès de l’équipe se ferme tout seul. Les données restent ici. Vide : pas de fin prévue.</p>
      <label for="lec">Lectures photo par mois</label><input id="lec" type="number" name="lectures_mois" min="0" max="5000" value="${k.lectures_mois}" required><p class="note">${pluriel(k.lectures, 'utilisée')} ce mois-ci. En plus, chaque personne est limitée à 10 par jour. Mettez 0 pour couper la lecture photo.</p><button class="bouton">Enregistrer</button></form>
    <a class="etat-jour" href="#creche.${id}.mascotte">${vignette(k.mascotte)}<span><b>La mascotte</b><small>${k.mascotte.nom}, à changer quand vous voulez</small></span>${ico('suite')}</a>
    <section class="bloc danger"><h2>Supprimer la crèche</h2><p>Efface définitivement l’équipe, les résultats, les stocks et le registre de nettoyage.</p><form data-f="supprimer"><label for="conf">Pour confirmer, recopiez « ${k.nom} »</label><input id="conf" name="confirmation" required autocomplete="off"><button class="bouton rouge">Supprimer définitivement</button></form></section>`, {
    garder: async (f) => { await api('PATCH', base, { nom: f.nom, ville: f.ville, fin: f.fin || null, lectures_mois: Number(f.lectures_mois) }); message('Enregistré.'); await recharger(); },
    supprimer: async (f) => { await api('DELETE', base, f); message('Crèche supprimée.'); aller('creches'); },
  });
}
// ---------- Contenus et accès ----------
async function contenus(page) {
  const [{ contenus: l }, { fiches: toutes }] = await Promise.all([api('GET', 'admin/contenus'), api('GET', 'admin/fiches')]);
  const bloc = (t, titre, u) => { const v = l.filter((c) => c.type === t); return html`<section class="bloc"><h2>${titre}</h2>${v.length ? html`<ul class="membres">${v.map((c) => html`<li><span><b>${c.titre}</b><small>${pluriel(c.taille, u)}, mis à jour le ${dateFr(c.maj.slice(0, 10))}</small></span></li>`)}</ul>` : html`<p class="note">Rien pour l’instant.</p>`}</section>`; };
  afficher(page, html`<header class="titre avec-action"><div><h1>Contenus</h1><p>Votre savoir-faire, partagé avec toutes les crèches que vous accompagnez.</p></div><label class="bouton photo">${ico('plus')} Importer un fichier<input type="file" accept="application/json,.json" data-c="importer"></label></header><section class="bloc"><div class="entete"><h2>Mes fiches</h2><button class="texte" data-a="fiche">Écrire une fiche</button></div>${toutes.length ? html`<ul class="membres">${toutes.map((x) => html`<li><span><b>${x.titre}</b><small>${x.theme}</small></span><button class="texte" data-a="fiche" data-id="${x.id}">Modifier</button></li>`)}</ul>` : html`<p class="note">Vos conseils, vos repères, vos protocoles types : écrivez une fiche, elle apparaît aussitôt chez les équipes.</p>`}</section>${bloc('parcours', 'Parcours', 'séance')}${bloc('quiz', 'Quiz', 'question')}`, {
    fiche: ({ id }) => {
      const x = toutes.find((y) => y.id === id) ?? { id: crypto.randomUUID(), titre: '', theme: '', texte: '' };
      const f = fenetre(id ? 'Modifier la fiche' : 'Nouvelle fiche', html`<form data-f="ok"><label for="ft">Titre</label><input id="ft" name="titre" value="${x.titre}" required maxlength="200"><label for="fh">Thème</label><input id="fh" name="theme" list="themes" value="${x.theme}" required maxlength="80" placeholder="Repas, sommeil, hygiène…"><datalist id="themes">${[...new Set(toutes.map((y) => y.theme))].map((t) => html`<option value="${t}">`)}</datalist>
        <label for="fx">Texte</label><textarea id="fx" name="texte" rows="12" required maxlength="20000">${x.texte}</textarea><p class="note">Laissez une ligne vide entre deux paragraphes. Commencez une ligne par « # » pour un sous-titre, par « - » pour une liste.</p>
        <div class="actions"><button class="bouton">Publier aux équipes</button>${id ? html`<button type="button" class="texte" data-a="supprimer">Supprimer</button>` : ''}</div></form>`, {
        ok: async (d) => { await api('POST', 'admin/contenus', { format: 'fiches-eaje', fiches: [{ id: x.id, ...d }] }); f.fermer(); message('Fiche publiée.'); await contenus(page); },
        supprimer: async () => { if (await confirmer('Supprimer cette fiche ?', 'Les équipes ne pourront plus la lire.', 'Supprimer')) { await api('DELETE', `admin/contenus/fiche/${x.id}`); f.fermer(); await contenus(page); } },
      });
    },
    importer: async (c) => { const f = c.files[0]; c.value = ''; if (!f) return; let j; try { j = JSON.parse(await f.text()); } catch { throw new Error('Ce fichier n’est pas lisible.'); } const { importes } = await api('POST', 'admin/contenus', j); message(`${pluriel(importes, 'contenu importé', 'contenus importés')}.`); await contenus(page); },
  });
}
async function acces(page) {
  const { admins, moi } = await api('GET', 'admin/admins');
  afficher(page, html`<header class="titre"><h1>Accès administrateur</h1><p>Ces personnes voient toutes les crèches. Gardez cette liste courte.</p></header>
    <section class="bloc"><ul class="membres">${admins.map((a) => html`<li><span><b>${a.prenom}</b><small>${a.email}, ${a.protege ? 'compte protégé' : 'protection à la prochaine connexion'}</small></span>${a.id === moi ? html`<em>vous</em>` : html`${a.protege ? html`<button class="texte" data-a="debloquer" data-id="${a.id}" data-n="${a.prenom}">Téléphone perdu</button>` : ''}<button class="texte" data-a="retirer" data-id="${a.id}" data-n="${a.prenom}">Retirer</button>`}</li>`)}</ul></section>
    <section class="bloc"><h2>Ma connexion en deux étapes</h2><p>À chaque connexion, votre téléphone donne un code temporaire. Il vous reste ${pluriel(admins.find((a) => a.id === moi).secours, 'code')} de secours.</p>${admins.length < 2 ? html`<p class="conseil"><b>Ajoutez un second administrateur.</b> Si vous perdez votre téléphone et vos codes de secours, c’est lui qui pourra vous débloquer.</p>` : ''}<button class="bouton doux" data-a="debloquer" data-id="${moi}">Changer de téléphone ou refaire mes codes</button></section>
    <section class="bloc"><h2>Ajouter un administrateur</h2><form data-f="ajouter"><div class="deux"><div><label for="ap">Prénom</label><input id="ap" name="prenom" required maxlength="40"></div><div><label for="ae">Adresse e-mail</label><input id="ae" name="email" type="email" autocomplete="off" required></div></div><label for="am">Mot de passe provisoire, 12 caractères minimum</label><input id="am" name="motdepasse" type="password" minlength="12" autocomplete="new-password" required><button class="bouton">Ajouter</button></form></section>
    <section class="bloc"><h2>Changer mon mot de passe</h2><form data-f="changer"><label for="ma">Mot de passe actuel</label><input id="ma" name="ancien" type="password" autocomplete="current-password" required><label for="mb">Nouveau mot de passe, 12 caractères minimum</label><input id="mb" name="nouveau" type="password" minlength="12" autocomplete="new-password" required><button class="bouton">Changer</button></form></section>`, {
    debloquer: ({ id, n }) => {
      const f = fenetre(n ? `Débloquer ${n}` : 'Refaire ma connexion en deux étapes', html`<p>${n ? `Assurez-vous d’abord, de vive voix, que la demande vient bien de ${n}. À sa prochaine connexion, son mot de passe suffira pour enregistrer un nouveau téléphone.` : 'Vous serez déconnecté·e de tous vos appareils. À la connexion suivante, vous enregistrerez votre téléphone et recevrez de nouveaux codes de secours.'}</p>
        <form data-f="ok"><label for="dm">Votre mot de passe</label><input id="dm" name="motdepasse" type="password" autocomplete="current-password" required><button class="bouton">Continuer</button></form>`, {
        ok: async (d) => { await api('POST', `admin/admins/${id}/double`, d); f.fermer(); message(n ? `${n} peut enregistrer un nouveau téléphone.` : 'Reconnectez-vous pour enregistrer votre téléphone.'); if (n) await acces(page); else { etat.moi = { compte: null }; aller('admin'); } },
      });
    },
    ajouter: async (f) => { await api('POST', 'admin/admins', f); message('Accès créé.'); await acces(page); },
    changer: async (f, el) => { await api('POST', 'admin/motdepasse', f); el.reset(); message('Mot de passe changé. Vos autres appareils sont déconnectés.'); },
    retirer: async ({ id, n }) => { if (await confirmer(`Retirer ${n} ?`, 'Son accès à toutes les crèches est coupé aussitôt.', 'Retirer')) { await api('DELETE', `admin/admins/${id}`); await acces(page); } },
  });
}
