// Arrivées, départs et codes : le même écran pour la directrice (son équipe) et pour l'administration.
import { afficher, api, confirmer, dateFr, fenetre, html, ico, imprimer, message, pluriel, sansComptes, vignette } from './outils.js';

const ROLES = { equipe: 'Équipe', direction: 'Direction' };

/** base : « direction » ou « admin/creches/<id> ». admin : peut aussi créer et gérer les accès de direction. */
export async function ecranPersonnes(zone, { base, creche, admin, change = () => {} }) {
  const { membres, revue } = await api('GET', `${base}/membres`), sansDirection = admin && !membres.some((m) => m.role === 'direction');
  const recharger = async () => { await change(); await ecranPersonnes(zone, { base, creche, admin, change }); };
  const trouver = (id) => membres.find((m) => m.id === id);
  const nouveauCode = async (m) => montrerCodes(creche, [[m.prenom, (await api('POST', `${base}/membres/${m.id}/code`)).code]]);
  afficher(zone, html`<section class="bloc"><h2>${admin ? 'Ajouter des personnes' : 'Une arrivée ?'}</h2>
      ${admin ? html`<p>Créez l’accès de la directrice. Elle ajoute et retire ensuite son équipe elle-même.</p>` : html`<p>Chaque personne reçoit un code à son nom, à utiliser dès aujourd’hui.</p>`}
      <form data-f="ajouter"><label for="pre">Prénoms, un par ligne</label><textarea id="pre" name="prenoms" rows="3" required placeholder="${sansDirection ? 'Nora' : 'Léa\nInès M.\nInès R.'}"></textarea>
        ${admin ? html`<fieldset class="simple"><legend>Leur accès</legend><label class="radio"><input type="radio" name="role" value="direction" ${sansDirection ? html`checked` : ''}> Direction : gère son équipe et les réglages, voit les résultats d’équipe</label><label class="radio"><input type="radio" name="role" value="equipe" ${sansDirection ? '' : html`checked`}> Équipe : parcours, quiz, stocks, nettoyage</label></fieldset>` : ''}
        <button class="bouton">Créer les codes</button></form></section>
    <section class="bloc"><h2>${pluriel(membres.length, 'personne')}</h2><ul class="membres">${membres.map((m) => html`<li><span><b>${m.prenom}</b><small>${ROLES[m.role]}, ${m.dormant ? 'pas venu·e depuis trois mois' : m.connecte ? 'compte activé' : 'pas encore connecté·e'}</small></span>${admin || m.role === 'equipe' ? html`<button class="texte" data-a="aide" data-id="${m.id}">Code perdu</button><button class="texte" data-a="retirer" data-id="${m.id}">${admin ? 'Retirer' : 'Départ'}</button>` : ''}</li>`)}</ul>
      ${admin ? '' : html`<p class="note">Les accès de direction sont créés par Edith.</p>`}</section>
    <section class="bloc"><h2>Garder les accès sûrs</h2><ol class="demarche"><li>Remettez chaque carte en main propre, jamais dans un groupe de messagerie.</li><li>Un code par personne, remplaçantes et stagiaires comprises. Personne ne signe avec le code d’une autre.</li><li>Carte perdue ? Créez un nouveau code tout de suite, l’ancien est coupé.</li><li>Retirez l’accès le jour du départ.</li><li>Relisez cette liste tous les trois mois.</li></ol>
      ${revue.a_faire ? html`<p class="conseil"><b>La liste est à relire.</b> Chaque personne travaille-t-elle encore ici ?</p>` : revue.le ? html`<p class="note">Liste relue le ${dateFr(revue.le)}.</p>` : ''}
      ${admin ? '' : html`<button class="bouton doux" data-a="relue">J’ai relu la liste, elle est à jour</button>`}</section>`, {
    ajouter: async (f) => {
      const noms = f.prenoms.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 40), codes = [];
      try { for (const prenom of noms) codes.push([prenom, (await api('POST', `${base}/membres`, { prenom, role: f.role })).code]); } finally { if (codes.length) { await recharger(); montrerCodes(creche, codes); } }
    },
    relue: async () => { await api('POST', 'direction/revue'); await recharger(); message('Merci. Prochaine relecture dans trois mois.'); },
    aide: ({ id }) => {
      const m = trouver(id);
      const f = fenetre(`Aider ${m.prenom}`, html`<div class="aides"><button class="bouton doux" data-a="code">Carte perdue : créer un nouveau code</button><p class="note">L’ancien code cesse de fonctionner. Le code secret et l’avancement sont gardés.</p>
          <button class="bouton doux" data-a="secret">Code secret oublié : repartir à zéro</button><p class="note">Un nouveau code est créé et ${m.prenom} choisit un autre code secret. Ses réponses personnelles sont effacées, pour que personne ne puisse les lire à sa place.</p></div>`, {
        code: async () => { f.fermer(); await nouveauCode(m); },
        secret: async () => { f.fermer(); if (await confirmer(`Repartir à zéro pour ${m.prenom} ?`, 'Ses séances, ses quiz et ses réponses sur les protocoles seront effacés. Ses signatures restent dans les registres.', 'Effacer et créer un code')) { const { code } = await api('POST', `${base}/membres/${m.id}/secret`); await recharger(); montrerCodes(creche, [[m.prenom, code]]); } },
      });
    },
    retirer: async ({ id }) => {
      const m = trouver(id);
      if (!await confirmer(`${m.prenom} quitte la crèche ?`, 'Son accès est coupé aussitôt et son avancement personnel est effacé. Ses signatures restent dans les registres de nettoyage et de stock.', 'Retirer son accès')) return;
      await api('DELETE', `${base}/membres/${m.id}`); await recharger(); message(`L’accès de ${m.prenom} est coupé.`);
    },
  });
}

function montrerCodes(k, codes) {
  const adresse = sansComptes() ? '' : location.host;
  fenetre(codes.length > 1 ? 'Les codes à remettre' : 'Le code à remettre', html`<p>Notez ou imprimez maintenant : ces codes ne seront plus affichés. Remettez chaque carte en main propre. À la première connexion, la personne choisit un code secret qu’elle garde pour elle.</p><ul class="codes">${codes.map(([n, c]) => html`<li>${vignette(k.mascotte)}<span><b>${n}</b><strong>${c}</strong><small>${k.nom}${adresse ? `, sur ${adresse}` : ''}</small></span></li>`)}</ul>
    <div class="actions"><button class="bouton" data-a="imprimer">${ico('imprimer')} Imprimer les cartes</button><button class="bouton doux" data-a="copier">Copier</button></div>`, {
    imprimer, copier: async () => { try { await navigator.clipboard.writeText(codes.map(([n, c]) => `${n} : ${c}`).join('\n')); message('Copié.'); } catch { throw new Error('La copie est bloquée ici. Notez les codes ou imprimez-les.'); } },
  });
}
