// Démarrage : qui est connecté, quel espace afficher.
import { afficher, aller, api, ecouterRoutes, etat, html, ico, imprimer, mascotte3d, message, nettoyer, route, sansComptes, vignette } from './outils.js';
import * as equipe from './equipe.js';
import { savoir } from './savoir.js';
import { ecranStocks } from './fournitures.js';
import { ecranHygiene } from './hygiene.js';
import { ecranAvis } from './familles.js';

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
    if (r === 'avis') return await ecranAvis(appli, route()[1]); // un parent, sans compte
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
// L'appareil retient les prénoms déjà passés : ensuite, un prénom et un code secret suffisent. Le code personnel gardé ici n'ouvre rien seul.
const memoire = {
  lire() { try { const m = JSON.parse(localStorage.getItem('appareil')); return { partage: Boolean(m.partage), gens: Array.isArray(m.gens) ? m.gens : [] }; } catch { return { partage: false, gens: [] }; } },
  garder(m) { try { localStorage.setItem('appareil', JSON.stringify(m)); } catch { /* navigation privée : on retapera le code */ } },
  oublier(code) { const m = memoire.lire(); m.gens = m.gens.filter((g) => g.code !== code); memoire.garder(m); },
};

function entree() {
  const { gens } = memoire.lire();
  afficher(appli, html`<main class="entree">
    <div class="scene"><canvas></canvas></div><section class="carte-entree"></section></main>`, { taper: () => saisirCode(), gens: () => choisirPersonne(), qui: ({ code }) => presenter(code) });
  if (gens.length) choisirPersonne(); else saisirCode();
  mascotte3d(appli.querySelector('canvas'), CASTOR, { decor: true }).then((m) => { m?.progres(0.4); m?.jouer('saluer'); });
}

const carteEntree = (contenu, actions) => afficher(appli.querySelector('.carte-entree'), contenu, actions);
function choisirPersonne() {
  carteEntree(html`<h1>Qui êtes-vous ?</h1><div class="gens">${memoire.lire().gens.map((g) => html`<button class="bouton doux" data-a="qui" data-code="${g.code}">${g.prenom}</button>`)}</div>
    <button class="discret" data-a="taper">Quelqu’un d’autre</button><a class="discret" href="#admin">Espace administrateur</a>`);
}
function saisirCode() {
  carteEntree(html`<h1>Bonjour !</h1><p>Tapez le code personnel qu’on vous a remis.</p>
      <form data-f="entrer"><label for="code">Mon code</label>
        <input id="code" name="code" data-i="code" class="code" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="16" required>
        <button class="bouton grand">Entrer ${ico('suite')}</button></form>
      <p class="note">Code perdu ? Demandez-en un nouveau à votre directrice.</p>
      <a class="discret" href="#admin">Espace administrateur</a>`, {
    code: (c) => { const v = c.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12); if (c.selectionStart === c.value.length) c.value = v.match(/.{1,4}/g)?.join('-') ?? ''; },
    entrer: ({ code }) => presenter(code),
  });
}
async function presenter(code) {
  let r;
  try { r = await api('POST', 'entrer', { code }); } catch (e) {
    // Un code remplacé ou retiré ne doit plus être proposé sur cet appareil.
    if (e.statut === 401 && memoire.lire().gens.some((g) => g.code === code)) { memoire.oublier(code); entree(); }
    throw e;
  }
  codeSecret(code, r);
}

// Deuxième étape : le code secret, choisi à la première connexion.
function codeSecret(code, { etape, prenom, chiffres }) {
  const nouveau = etape === 'choisir', { partage, gens } = memoire.lire(), connu = gens.some((g) => g.code === code);
  const champ = (id, t) => html`<label for="${id}">${t}</label><input id="${id}" name="${id}" class="code" type="password" inputmode="numeric" pattern="[0-9]{${chiffres}}" title="${chiffres} chiffres" maxlength="${chiffres}" autocomplete="off" required>`;
  carteEntree(html`<h1>Bonjour ${prenom} !</h1><p>${nouveau ? `Choisissez un code secret à ${chiffres} chiffres. Il protège vos réponses et votre signature : ne le donnez à personne, même à votre directrice.` : `Tapez votre code secret à ${chiffres} chiffres.`}</p>
    <form data-f="secret">${champ('pin', 'Mon code secret')}${nouveau ? champ('pin2', 'Encore une fois') : ''}
      ${connu ? '' : html`<fieldset class="simple"><legend>Cet appareil</legend><label class="radio"><input type="radio" name="appareil" value="moi" ${partage ? '' : html`checked`}> C’est le mien</label><label class="radio"><input type="radio" name="appareil" value="creche" ${partage ? html`checked` : ''}> C’est celui de la crèche : il se verrouille après 10 minutes sans usage</label></fieldset>`}
      <button class="bouton grand">${nouveau ? 'Garder ce code' : 'Entrer'}</button></form>
    ${nouveau ? '' : html`<p class="note">Oublié ? Votre directrice peut vous faire repartir à zéro.</p>`}<button class="discret" data-a="${gens.length ? 'gens' : 'taper'}">Ce n’est pas moi</button>`, {
    secret: async ({ pin, pin2, appareil }) => {
      if (nouveau && pin !== pin2) throw new Error('Les deux codes sont différents.');
      const commun = connu ? partage : appareil === 'creche';
      await api('POST', 'entrer', { code, partage: commun, [nouveau ? 'nouveau' : 'pin']: pin });
      memoire.garder({ partage: commun, gens: [...memoire.lire().gens.filter((g) => g.code !== code), { prenom, code }].sort((a, b) => a.prenom.localeCompare(b.prenom, 'fr')) });
      aller('accueil', { remplacer: true }); await demarrer();
    },
  });
  appli.querySelector('#pin').focus();
}

// Tablette de la crèche : la personne suivante ne doit pas signer sous le nom de la précédente.
let dernierGeste = Date.now();
for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { dernierGeste = Date.now(); }, true);
setInterval(() => { if (etat.moi?.compte?.partage && Date.now() - dernierGeste > 10 * 60_000) { dernierGeste = Date.now(); sortir().catch(() => location.reload()); } }, 15_000);

function connexionAdmin() {
  afficher(appli, html`<main class="entree admin"><section class="carte-entree"><h1>Espace administrateur</h1><p>Réservé à Edith et aux administrateurs de l’application.</p>
    <form data-f="connexion"><label for="email">Adresse e-mail</label><input id="email" name="email" type="email" autocomplete="username" required>
      <label for="mdp">Mot de passe</label><input id="mdp" name="motdepasse" type="password" autocomplete="current-password" required>
      <button class="bouton grand">Se connecter</button></form>
    ${etat.moi?.vierge ? html`<a class="discret" href="#installer">Première installation</a>` : ''}
    <a class="discret" href="#entree">J’ai un code d’équipe</a></section></main>`, {
    connexion: async (d) => doubleVerif(d, await api('POST', 'connexion', d)),
  });
}

// Un code temporaire, affiché par le téléphone, s'ajoute au mot de passe.
async function doubleVerif({ email, motdepasse }, { etape, cle, lien }) {
  const activer = etape === 'activer', entrer = async () => { aller('creches', { remplacer: true }); await demarrer(); };
  carteEntree(html`<h1>${activer ? 'Protéger votre compte' : 'Code temporaire'}</h1>
    ${activer ? html`<p>Votre compte ouvre toutes les crèches. Votre téléphone affichera un code à taper après le mot de passe.</p>
      <ol class="demarche"><li>Avec l’appareil photo du téléphone, visez ce carré, puis ajoutez le code à l’application Mots de passe (iPhone) ou Google Authenticator.<div class="qr"></div>
        <details><summary>Je n’arrive pas à viser le carré</summary><p><a class="texte" href="${lien}">Ajouter sur cet appareil</a>, ou recopiez cette clé dans l’application :</p><p class="cle">${cle.match(/.{4}/g).join(' ')}</p></details></li><li>Tapez les 6 chiffres affichés.</li></ol>`
      : html`<p>Tapez les 6 chiffres affichés par l’application de votre téléphone.</p>`}
    <form data-f="double"><label for="otp">Code à 6 chiffres</label><input id="otp" name="code" class="code" inputmode="${activer ? 'numeric' : 'text'}" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="14" required><button class="bouton grand">${activer ? 'Activer' : 'Entrer'}</button></form>
    ${activer ? '' : html`<p class="note">Pas votre téléphone ? Tapez ici un code de secours. Chacun sert une seule fois.</p>`}`, {
    double: async ({ code }) => { const r = await api('POST', 'connexion', { email, motdepasse, code }); if (r.secours) codesSecours(r.secours, entrer); else await entrer(); },
  });
  if (activer) { const { default: qr } = await import('../gen/qr.js'); const z = appli.querySelector('.qr'); if (z) z.innerHTML = qr(lien); } else appli.querySelector('#otp').focus();
}
function codesSecours(codes, entrer) {
  carteEntree(html`<h1>Vos codes de secours</h1><p>Si vous perdez votre téléphone, un de ces codes le remplace. Chacun sert une seule fois. Imprimez-les et rangez-les loin de l’iPad : ils ne seront plus affichés.</p>
    <ul class="secours">${codes.map((c) => html`<li>${c}</li>`)}</ul><button class="bouton doux" data-a="imprimer">${ico('imprimer')} Imprimer</button>
    <form data-f="fini"><label class="radio"><input type="checkbox" required> J’ai rangé mes codes en lieu sûr</label><button class="bouton grand">Ouvrir mon espace</button></form>`, { imprimer, fini: entrer });
}

function installer() {
  afficher(appli, html`<main class="entree admin"><section class="carte-entree"><h1>Première installation</h1><p>Créez le premier compte administrateur. Cette page disparaît ensuite.</p>
    <form data-f="installer"><label for="cle">Clé d’installation</label><input id="cle" name="cle" type="password" autocomplete="off" required>
      <label for="prenom">Prénom</label><input id="prenom" name="prenom" required maxlength="40"><label for="email">Adresse e-mail</label><input id="email" name="email" type="email" autocomplete="username" required>
      <label for="mdp">Mot de passe, 12 caractères minimum</label><input id="mdp" name="motdepasse" type="password" autocomplete="new-password" minlength="12" required>
      <button class="bouton grand">Créer le compte</button></form></section></main>`, {
    installer: async (d) => doubleVerif(d, await api('POST', 'initialiser', d)),
  });
}

// ---------- Cadre de l'espace équipe ----------
async function ouvrirEquipe(r, ici) {
  const { compte, creche } = etat.moi, m = creche.mascotte;
  if (r === 'seance') return equipe.seance(appli, route()[1]);
  if (r === 'autoeval') return equipe.autoeval(appli, route()[1]);
  if (r === 'quiz' && route()[1]) return equipe.quiz(appli, route()[1]);
  const menu = [['accueil', 'maison', 'Accueil'], ['stocks', 'stock', 'Stocks'], ['hygiene', 'propre', 'Nettoyage'], ['savoir', 'fiche', 'Savoir-faire'], compte.role === 'direction' ? ['qualite', 'drapeau', 'Qualité'] : ['actions', 'drapeau', 'Actions']];
  if (r === 'equipe') return aller('qualite.equipe', { remplacer: true });
  const actif = r === 'quiz' ? 'savoir' : menu.some(([x]) => x === r) ? r : 'accueil';
  afficher(appli, html`<div class="cadre"><nav class="menu" aria-label="Menu"><a class="marque" href="#accueil">${vignette(m)}<span>${creche.nom}</span></a>
      ${menu.map(([x, i, t]) => html`<a class="onglet" href="#${x}" ${x === actif ? html`aria-current="page"` : ''}>${ico(i)}<span>${t}</span></a>`)}
      ${sansComptes() ? '' : html`<button class="onglet sortie" data-a="sortir">${ico('sortir')}<span>${compte.prenom}, quitter</span></button>`}</nav>
    <main id="page"><p class="chargement">Un instant…</p></main></div>`, { sortir });
  const page = appli.querySelector('#page'), gere = compte.role === 'direction';
  if (actif === 'accueil') await equipe.accueil(page, sortir);
  else if (actif === 'stocks') await ecranStocks(page, { base: 'equipe', lien: 'stocks', creche: etat.moi.creche.nom, lecture: true, mascotte: m }, route()[1]);
  else if (actif === 'hygiene') await ecranHygiene(page, { base: 'equipe', creche: etat.moi.creche.nom, gere, mascotte: m, signer: true });
  else if (actif === 'savoir') await savoir(page, r === 'quiz' ? 'quiz' : route()[1], route()[2]);
  else if (actif === 'actions') await equipe.mesActions(page);
  else await equipe.qualite(page, route()[1]);
}

export async function sortir() {
  await api('POST', 'sortir'); etat.moi = null; aller('entree', { remplacer: true }); message('À bientôt !'); await demarrer();
}

ecouterRoutes(ouvrir);
demarrer();
