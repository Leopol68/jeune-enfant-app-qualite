// Protocoles : chacune dit où elle en est, l'équipe voit où elle en est ensemble.
import { afficher, api, dateFr, html, jourLocal, message, pluriel } from './outils.js';

const STATUTS = [['applique', 'Je l’applique'], ['connu', 'Je le connais'], ['non_connu', 'Je ne le connais pas']];

export async function ecranProtocoles(zone, quiz) {
  const { groupes, statuts } = await api('GET', 'equipe/protocoles'), total = groupes.reduce((t, g) => t + g.protocoles.length, 0);
  const carte = (p) => html`<b>${p.titre}</b><div class="statuts" role="group" aria-label="${p.titre}">${STATUTS.map(([v, t]) => html`<button data-a="dire" data-p="${p.id}" data-v="${v}" aria-pressed="${statuts[p.id] === v}">${t}</button>`)}</div>${statuts[p.id] === 'non_connu' ? (quiz.includes(p.id) ? html`<a class="texte" href="#quiz.${p.id}">Le découvrir avec le quiz</a>` : html`<small>Demandez à votre directrice où le lire.</small>`) : ''}`;
  const jauge = () => { const n = Object.keys(statuts).length; return html`<i style="width:${(n / total) * 100}%"></i><span>${n === total ? 'Vous avez répondu à tout, merci' : `${n} sur ${total}`}</span>`; };
  afficher(zone, html`<p class="note">Répondez franchement : ne pas connaître un protocole sert à savoir quoi travailler ensemble. Votre directrice et Edith voient le total de l’équipe, pas votre réponse.</p><div class="jauge grande">${jauge()}</div>
    ${groupes.map((g) => html`<section class="groupe"><h2>${g.titre}</h2><ul class="protocoles">${g.protocoles.map((p) => html`<li id="prot-${p.id}">${carte(p)}</li>`)}</ul></section>`)}`, {
    dire: async ({ p, v }) => {
      const statut = statuts[p] === v ? null : v; // un second appui efface la réponse
      await api('PUT', 'equipe/protocoles', { protocole: p, statut });
      if (statut) statuts[p] = statut; else delete statuts[p];
      const li = zone.querySelector(`#prot-${p}`); if (!li) return;
      afficher(li, carte(groupes.flatMap((g) => g.protocoles).find((x) => x.id === p))); li.querySelector(`[data-v=${v}]`).focus({ preventScroll: true });
      afficher(zone.querySelector('.jauge'), jauge());
      if (statut && Object.keys(statuts).length === total) message('Merci, vous avez répondu à tous les protocoles.');
    },
  });
}

/** Totaux d'équipe, pour la direction et l'administration. */
export function vueProtocoles({ membres, seuil, groupes }) {
  const tous = groupes.flatMap((g) => g.protocoles), aVoir = tous.filter((p) => p.totaux?.non_connu).sort((a, b) => b.totaux.non_connu / b.reponses - a.totaux.non_connu / a.reponses);
  return html`<section class="bloc etat-protocoles"><div class="entete"><h2>Protocoles</h2><p>${pluriel(membres, 'personne')} dans l’équipe<span class="papier">, au ${dateFr(jourLocal(), { day: 'numeric', month: 'long', year: 'numeric' })}</span></p></div>
    ${aVoir.length ? html`<div class="conseil"><p><b>À travailler en premier</b></p><ul>${aVoir.slice(0, 3).map((p) => html`<li>${p.titre}, inconnu de ${p.totaux.non_connu} sur ${p.reponses}</li>`)}</ul></div>` : ''}
    <p class="legende"><span><i class="carre applique"></i> Appliqué</span><span><i class="carre connu"></i> Connu</span><span><i class="carre non_connu"></i> Pas connu</span></p><p class="note">Un total s’affiche à partir de ${seuil} réponses. Personne ne voit la réponse d’une personne.</p>
    ${groupes.map((g) => html`<h3>${g.titre}</h3><ul class="totaux">${g.protocoles.map((p) => html`<li><span>${p.titre}</span>${p.totaux ? html`<div class="parts" role="img" aria-label="${p.totaux.applique} appliquent, ${p.totaux.connu} connaissent, ${p.totaux.non_connu} ne connaissent pas">${STATUTS.filter(([v]) => p.totaux[v]).map(([v]) => html`<i class="${v}" style="flex:${p.totaux[v]}">${p.totaux[v]}</i>`)}</div>` : html`<small>${p.reponses ? pluriel(p.reponses, 'réponse') : 'Pas encore de réponse'}</small>`}</li>`)}</ul>`)}</section>`;
}
