// Démarrage : qui est connecté, quel espace afficher.
import { afficher, aller, api, ecouterRoutes, etat, html, ico, mascotte3d, message, nettoyer, route, vignette } from './outils.js';
import * as equipe from './equipe.js';
import { savoir } from './savoir.js';
import { ecranStock } from './stock.js';
import { ecranHygiene } from './hygiene.js';

const appli = document.getElementById('appli');
const CASTOR = { espece: 'castor', nom: 'Castor', couleur: '#9a5b34', accessoire: 'foulard', teinte: '#ec7f37' };

export async function demarrer() {
  try { etat.moi = await api('GET', 'moi'); } catch (e) {
    afficher(appli, html`<main class="seul"><h1>Pas de connexion</h1><p>${e.message}</p><button class="bouton" data-a="encore">Réessayer</button>
      <p class="note">Edith : vos audits restent accessibles hors ligne à l’adresse <a class="texte" href="/audits/">Mes audits</a>, sur l’iPad où vous les avez ouverts.</p></main>`, { encore: demarrer });
    return;
  }
  return ouvrir();
}

let tour = 0;
async function ouvrir() {
  const moi = etat.moi?.compte, [r] = route(), ici = ++tour;
  nettoyer(); document.querySelectorAll('dialog').forEach((d) => d.close()); scrollTo(0, 0);
  try {
    if (!moi) return etat.moi?.vierge && r === 'installer' ? installer() : r === 'admin' ? connexionAdmin() : entree();
    if (moi.role === 'admin') {
      const { ouvrirAdmin } = await import('../admin/admin.js');
      return await ouvrirAdmin(appli);
    }
    await ouvrirEquipe(r, ici);
  } catch (e) {
    if (ici !== tour) return;
    console.error(e);
    afficher(appli.querySelector('#page') ?? appli, html`<div class="seul"><h1>Impossible d’afficher cette page</h1><p>${e.message}</p><button class="bouton" data-a="encore">Réessayer</button></div>`, { encore: ouvrir });
  }
}

// ---------- Entrée ----------
function entree() {
  afficher(appli, html`<main class="entree">
    <div class="scene"><canvas></canvas></div>
    <section class="carte-entree"><h1>Bonjour !</h1><p>Tapez le code personnel qu’Edith vous a remis.</p>
      <form data-f="entrer"><label for="code">Mon code</label>
        <input id="code" name="code" data-i="code" class="code" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="16" required>
        <button class="bouton grand">Entrer ${ico('suite')}</button></form>
      <p class="note">Code perdu ? Demandez-en un nouveau à votre accompagnante.</p>
      <a class="discret" href="#admin">Espace administrateur</a></section></main>`, {
    code: (c) => { const v = c.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12); if (c.selectionStart === c.value.length) c.value = v.match(/.{1,4}/g)?.join('-') ?? ''; },
    entrer: async ({ code }) => { await api('POST', 'entrer', { code }); aller('accueil', { remplacer: true }); await demarrer(); },
  });
  mascotte3d(appli.querySelector('canvas'), CASTOR, { decor: true }).then((m) => { m?.progres(0.4); m?.jouer('saluer'); });
}

function connexionAdmin() {
  afficher(appli, html`<main class="entree admin"><section class="carte-entree"><h1>Espace administrateur</h1><p>Réservé à Edith et aux administrateurs de l’application.</p>
    <form data-f="connexion"><label for="email">Adresse e-mail</label><input id="email" name="email" type="email" autocomplete="username" required>
      <label for="mdp">Mot de passe</label><input id="mdp" name="motdepasse" type="password" autocomplete="current-password" required>
      <button class="bouton grand">Se connecter</button></form>
    ${etat.moi?.vierge ? html`<a class="discret" href="#installer">Première installation</a>` : ''}
    <a class="discret" href="#entree">J’ai un code d’équipe</a></section></main>`, {
    connexion: async (d) => { await api('POST', 'connexion', d); aller('creches', { remplacer: true }); await demarrer(); },
  });
}

function installer() {
  afficher(appli, html`<main class="entree admin"><section class="carte-entree"><h1>Première installation</h1><p>Créez le premier compte administrateur. Cette page disparaît ensuite.</p>
    <form data-f="installer"><label for="cle">Clé d’installation</label><input id="cle" name="cle" type="password" autocomplete="off" required>
      <label for="prenom">Prénom</label><input id="prenom" name="prenom" required maxlength="40"><label for="email">Adresse e-mail</label><input id="email" name="email" type="email" autocomplete="username" required>
      <label for="mdp">Mot de passe, 12 caractères minimum</label><input id="mdp" name="motdepasse" type="password" autocomplete="new-password" minlength="12" required>
      <button class="bouton grand">Créer le compte</button></form></section></main>`, {
    installer: async (d) => { await api('POST', 'initialiser', d); aller('creches', { remplacer: true }); await demarrer(); },
  });
}

// ---------- Cadre de l'espace équipe ----------
async function ouvrirEquipe(r, ici) {
  const { compte, creche } = etat.moi, m = creche.mascotte;
  if (r === 'seance') return equipe.seance(appli, route()[1]);
  if (r === 'autoeval') return equipe.autoeval(appli, route()[1]);
  if (r === 'quiz' && route()[1]) return equipe.quiz(appli, route()[1]);
  const menu = [['accueil', 'maison', 'Accueil'], ['stocks', 'stock', 'Stocks'], ['hygiene', 'propre', 'Nettoyage'], ['savoir', 'fiche', 'Savoir-faire'], ...(compte.role === 'direction' ? [['equipe', 'equipe', 'Équipe']] : [])];
  const actif = r === 'quiz' ? 'savoir' : menu.some(([x]) => x === r) ? r : 'accueil';
  afficher(appli, html`<div class="cadre"><nav class="menu" aria-label="Menu"><a class="marque" href="#accueil">${vignette(m)}<span>${creche.nom}</span></a>
      ${menu.map(([x, i, t]) => html`<a class="onglet" href="#${x}" ${x === actif ? html`aria-current="page"` : ''}>${ico(i)}<span>${t}</span></a>`)}
      <button class="onglet sortie" data-a="sortir">${ico('sortir')}<span>${compte.prenom}, quitter</span></button></nav>
    <main id="page"><p class="chargement">Un instant…</p></main></div>`, { sortir });
  const page = appli.querySelector('#page'), gere = compte.role === 'direction';
  if (actif === 'accueil') await equipe.accueil(page, sortir);
  else if (actif === 'stocks') await ecranStock(page, { base: 'equipe', gere, lecture: true, mascotte: m });
  else if (actif === 'hygiene') await ecranHygiene(page, { base: 'equipe', gere, mascotte: m, signer: true });
  else if (actif === 'savoir') await savoir(page, r === 'quiz' ? 'quiz' : route()[1]);
  else await equipe.direction(page);
}

export async function sortir() {
  await api('POST', 'sortir'); etat.moi = null; aller('entree', { remplacer: true }); message('À bientôt !'); await demarrer();
}

ecouterRoutes(ouvrir);
demarrer();
