// Savoir-faire : les fiches d'Edith, les quiz, et une question à lui poser directement.
import { ecranProtocoles } from './protocoles.js';
import { afficher, api, bulle, dateFr, etat, fenetre, html, ico, message } from './outils.js';

/** Texte simple d'une fiche : « # » pour un sous-titre, « - » pour une liste, ligne vide entre paragraphes. */
export const mettreEnForme = (t) => t.split(/\n\s*\n/).map((bloc) => {
  const l = bloc.split('\n').map((x) => x.trim()).filter(Boolean), sortie = []; let liste = [];
  const vider = () => { if (liste.length) sortie.push(html`<ul>${liste.map((x) => html`<li>${x}</li>`)}</ul>`); liste = []; };
  for (const x of l) if (x.startsWith('- ')) liste.push(x.slice(2)); else { vider(); sortie.push(x.startsWith('#') ? html`<h3>${x.replace(/^#+\s*/, '')}</h3>` : html`<p>${x}</p>`); }
  vider(); return sortie;
});

export async function savoir(page, onglet = 'protocoles') {
  const m = etat.moi.creche.mascotte;
  const [{ fiches }, { questions }, d] = await Promise.all([api('GET', 'equipe/fiches'), api('GET', 'equipe/questions'), api('GET', 'equipe/accueil')]);
  const listeFiches = (q = '') => {
    const v = fiches.filter((f) => `${f.titre} ${f.theme} ${f.texte}`.toLowerCase().includes(q));
    return v.length ? [...new Set(v.map((f) => f.theme))].map((t) => html`<section class="groupe"><h2>${t}</h2><ul class="liste-quiz">${v.filter((f) => f.theme === t).map((f) => html`<li><button data-a="lire" data-id="${f.id}"><span>${f.titre}</span>${ico('suite')}</button></li>`)}</ul></section>`) : html`<p class="vide">Aucune fiche ne correspond.</p>`;
  };
  const vues = {
    protocoles: () => html`<div id="protocoles"></div>`,
    fiches: () => (fiches.length ? html`<label class="recherche">${ico('chercher')}<input type="search" data-i="chercher" placeholder="Repas, sieste, biberon…" aria-label="Chercher une fiche"></label><div id="fiches">${listeFiches()}</div>` : bulle(m, html`<p>Les fiches d’Edith arriveront ici. En attendant, essayez un quiz.</p>`)),
    quiz: () => (d.quiz.length ? html`<p class="note">Autant de fois que vous voulez. Votre score reste visible de vous seul·e.</p><ul class="liste-quiz">${d.quiz.map((q) => { const a = d.avancement[`quiz:${q.id}`]; return html`<li><a href="#quiz.${q.id}"><span>${q.titre}</span>${a ? html`<em class="${a.score === a.sur ? 'plein-score' : ''}">${a.score}/${a.sur}</em>` : ''}${ico('suite')}</a></li>`; })}</ul>` : bulle(m, html`<p>Les quiz arrivent bientôt. Edith doit encore les ajouter.</p>`)),
    edith: () => html`<section class="bloc"><h2>Poser une question à Edith</h2><form data-f="poser"><label for="q">Une situation qui vous questionne, un doute, une idée</label><textarea id="q" name="texte" rows="4" maxlength="1000" required></textarea><p class="note">Edith verra votre prénom, votre directrice non. N’écrivez ni nom d’enfant, ni information de santé. Pour une urgence, suivez le protocole de la crèche.</p><button class="bouton">Envoyer à Edith</button></form></section>
      ${questions.length ? html`<ul class="questions">${questions.map((q) => html`<li class="bloc"><p class="note">Le ${dateFr(q.le.slice(0, 10))}</p><p>${q.texte}</p>${q.reponse ? html`<p class="reponse"><b>Edith :</b> ${q.reponse}</p>` : html`<p class="note">En attente de réponse</p>`}</li>`)}</ul>` : ''}`,
  };
  const o = vues[onglet] ? onglet : 'protocoles';
  afficher(page, html`<header class="titre"><h1>Savoir-faire</h1><p>L’expérience d’Edith, à portée de main entre deux visites.</p></header>
    <nav class="sous-menu" aria-label="Savoir-faire">${[['protocoles', 'Protocoles'], ['fiches', 'Fiches'], ['quiz', 'Quiz'], ['edith', 'Demander à Edith']].map(([v, t]) => html`<a href="#savoir.${v}" ${v === o ? html`aria-current="page"` : ''}>${t}</a>`)}</nav>${vues[o]()}`, {
    chercher: (c) => { afficher(page.querySelector('#fiches'), listeFiches(c.value.trim().toLowerCase())); },
    lire: ({ id }) => { const f = fiches.find((x) => x.id === id); fenetre(f.titre, html`<article class="fiche">${mettreEnForme(f.texte)}</article><a class="texte" href="#savoir.edith">${ico('question')} Une question sur cette fiche ?</a>`); },
    poser: async (f) => { await api('POST', 'equipe/questions', f); message('Question envoyée à Edith.'); await savoir(page, 'edith'); },
  });
  if (o === 'protocoles') await ecranProtocoles(page.querySelector('#protocoles'), d.quiz.map((q) => q.id));
}
