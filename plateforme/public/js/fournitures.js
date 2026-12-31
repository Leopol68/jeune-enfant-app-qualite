// Stocks : trois rayons, une personne responsable pour chacun. Les repas gardent leur écran (stock.js) ; pharmacie et couches sont ici.
import { afficher, api, bulle, confirmer, dateCourte, dateFr, fenetre, html, ico, message, pluriel } from './outils.js';
import { zonePdf } from './pdf.js';
import { ecranStock } from './stock.js';

export const RAYONS = { repas: 'Repas', pharmacie: 'Pharmacie', couches: 'Couches et change' };
const ROLE = { repas: 'suit les livraisons et les dates, et fixe les quantités minimales', pharmacie: 'tient la liste, retire ce qui est périmé et signe la vérification', couches: 'compte les paquets chaque semaine et prévient avant la rupture' };

/** ctx : { base, creche, gere, lecture, mascotte, lien } ; lien est l'adresse de l'écran, sans le rayon. */
export async function ecranStocks(page, ctx, demande) {
  const r = RAYONS[demande] ? demande : 'repas', { rayons, nomme, personnes } = await api('GET', `${ctx.base}/stock/responsables`), moi = rayons.find((x) => x.id === r), qui = moi.responsable;
  const alerte = (x) => x.perimes || x.manques || x.controle?.a_faire;
  afficher(page, html`${ctx.titre === false ? '' : html`<header class="titre"><h1>Stocks</h1></header>`}
    <nav class="sous-menu rayons" aria-label="Stocks">${rayons.map((x) => html`<a href="#${ctx.lien}.${x.id}" ${x.id === r ? html`aria-current="page"` : ''}>${RAYONS[x.id]}${alerte(x) ? html`<i class="point-alerte" role="img" aria-label="à voir"></i>` : ''}</a>`)}</nav>
    <div class="responsable ${qui ? '' : 'libre'}">${ico('equipe')}<span><b>${moi.moi ? 'Vous êtes responsable de ce stock' : qui ? `Responsable : ${qui.prenom}` : 'Pas encore de responsable'}</b><small>${qui ? `Depuis le ${dateFr(qui.depuis)}` : nomme ? 'Nommez une personne de l’équipe' : 'C’est la direction qui la nomme'}</small></span>${nomme ? html`<button class="bouton petit ${qui ? 'doux' : ''}" data-a="nommer">${qui ? 'Changer' : 'Nommer'}</button>` : ''}</div>
    <div class="rayon"></div>`, {
    nommer: () => {
      const f = fenetre(`Responsable : ${RAYONS[r].toLowerCase()}`, html`<p>Cette personne ${ROLE[r]}. Toute l’équipe peut continuer à noter ce qui entre et ce qui sort.</p><form data-f="ok"><label for="rq">Qui ?</label><select id="rq" name="compte"><option value="">Personne pour l’instant</option>${personnes.map((p) => html`<option value="${p.id}" ${p.id === qui?.id ? html`selected` : ''}>${p.prenom}${p.role === 'direction' ? ', direction' : ''}</option>`)}</select><p class="note">Si cette personne quitte la crèche, vous serez invitée à en nommer une autre.</p><button class="bouton">Enregistrer</button></form>`, {
        ok: async ({ compte }) => { await api('PUT', `${ctx.base}/stock/responsables`, { rayon: r, compte }); f.fermer(); await ecranStocks(page, ctx, r); message(compte ? `${personnes.find((p) => p.id === compte).prenom} est responsable de ce stock.` : 'Ce stock n’a plus de responsable.'); },
      });
    },
  });
  const zone = page.querySelector('.rayon');
  return r === 'repas' ? ecranStock(zone, ctx) : ecranRayon(zone, { ...ctx, recharger: () => ecranStocks(page, ctx, r) }, r);
}

// ---------- Pharmacie et couches ----------
const QUOI = { entree: 'Entrée', utilise: 'Utilisé', jete: 'Jeté', compte: 'Comptage' };
const PAS = (n, max = 999) => html`<div class="pas"><button type="button" class="rond" data-a="pas" data-v="-1" aria-label="Moins">−</button><input name="quantite" type="number" inputmode="numeric" min="1" max="${max}" value="${n}" aria-label="Quantité" required><button type="button" class="rond" data-a="pas" data-v="1" aria-label="Plus">+</button></div>`;
const pas = ({ v }, b) => { const c = b.parentNode.querySelector('input'); c.value = Math.min(c.max, Math.max(c.min, (Number(c.value) || 0) + Number(v))); };

async function ecranRayon(zone, ctx, r) {
  const url = (s = '') => `${ctx.base}/stock/rayon/${r}${s}`, d = await api('GET', url()), pharmacie = r === 'pharmacie', unite = (n) => (pharmacie ? String(n) : pluriel(n, 'paquet'));
  const recharger = async () => { const y = scrollY; await ctx.recharger(); scrollTo(0, y); }, trouver = (id) => d.articles.find((a) => a.id === id);
  const finir = async (f, texte) => { f.fermer(); await recharger(); message(texte); };
  const etat = (a) => (a.perimes ? ['urgent', `${a.lots.reduce((t, l) => t + (l.limite && l.jours < 0 ? l.quantite : 0), 0)} à jeter, périmé`] : a.manque ? ['attention', a.total ? `En racheter ${a.manque}` : 'Il n’y en a plus'] : a.proche ? ['attention', `À remplacer avant le ${dateFr(a.lots.find((l) => l.jours >= 0).limite)}`] : a.autonomie != null ? ['', `${pluriel(a.autonomie, 'jour')} d’avance`] : ['', '']);
  const carte = (a) => { const [c, t] = etat(a); return html`<li><button class="produit ${c}" data-a="ouvrir" data-id="${a.id}"><span class="nom"><b>${a.nom}</b><small>${a.minimum ? `Minimum ${a.minimum}` : 'Sans minimum'}</small></span><span class="date">${t}</span><span class="qte">${a.total}</span></button></li>`; };
  const rang = (a) => (a.perimes ? 0 : a.manque || a.proche ? 1 : 2), voir = d.articles.filter((a) => rang(a) < 2).sort((a, b) => rang(a) - rang(b)), ok = d.articles.filter((a) => rang(a) === 2);
  const depart = pharmacie ? d.referentiel.articles : d.depart;

  const source = () => html`<section class="bloc"><div class="entete"><h2>Référentiel utilisé</h2>${d.referentiel.valide ? html`<p>Validé</p>` : ''}</div><p><b>${d.referentiel.titre}</b></p><p class="note">${d.referentiel.source}</p>${d.referentiel.valide ? '' : html`<p class="conseil"><b>Point de départ, pas une règle pour les crèches.</b> À faire valider par votre référent santé ou la PMI.</p>`}
    ${d.gere && d.articles.length && d.absents.length ? html`<p>${pluriel(d.absents.length, 'article')} du référentiel ne ${d.absents.length > 1 ? 'sont' : 'est'} pas dans votre liste.</p><button class="bouton doux" data-a="completer">Ajouter ce qui manque</button>` : ''}</section>`;
  const controle = () => { const c = d.controle; return html`<section class="etat-jour ${c.a_faire ? 'attention' : ''}">${ico('calendrier')}<span><b>${c.a_faire ? 'Vérification à faire' : `Prochaine vérification : ${dateFr(c.prochain)}`}</b><small>${c.dernier ? `Dernière le ${dateCourte(c.dernier.le)}, signée par ${c.dernier.par}` : 'Jamais vérifiée dans l’appli'}</small></span>${d.signe ? html`<button class="bouton petit ${c.a_faire ? '' : 'doux'}" data-a="verifier">Vérifier</button>` : ''}</section>`; };

  afficher(zone, html`${!d.articles.length ? html`${bulle(ctx.mascotte, html`<p>${d.gere ? `La liste est vide. Je vous propose ${pluriel(depart.length, 'article')} pour commencer. Vous garderez ceux qui vous servent.` : 'La liste n’est pas encore prête. La direction ou la personne responsable peut la créer.'}</p>`)}${d.gere ? html`<div class="actions"><button class="bouton" data-a="partir">Voir la liste proposée</button><button class="bouton doux" data-a="ajouter">Ajouter à la main</button></div>` : ''}`
    : html`${pharmacie ? controle() : html`<div class="actions"><button class="bouton" data-a="compter">Compter le stock</button><small>Une fois par semaine suffit : l’appli calcule les jours d’avance.</small></div>`}
      ${voir.length ? html`<section class="groupe"><h2>À voir <span>${voir.length}</span></h2><ul>${voir.map(carte)}</ul></section>` : ''}
      ${ok.length ? html`<section class="groupe"><h2>${voir.length ? 'Le reste est en ordre' : 'Tout est en ordre'} <span>${ok.length}</span></h2><ul>${ok.map(carte)}</ul></section>` : ''}
      <div class="actions">${d.gere ? html`<button class="texte" data-a="ajouter">${ico('plus')} Ajouter un article</button>` : ''}<button class="texte" data-a="historique">${ico('audit')} Historique</button>${pharmacie && d.controles.length ? html`<button class="texte" data-a="registre">${ico('ok')} Vérifications signées</button>` : ''}</div>`}
    ${pharmacie ? html`<p class="etiquette">Ici, seulement le matériel de la crèche. N’écrivez jamais le nom d’un enfant ni son traitement : les médicaments apportés par une famille se notent dans le registre prévu par votre protocole.</p>${source()}` : ''}`, {
    partir: () => choisir(depart), completer: () => choisir(d.absents),
    ajouter: () => editer(), ouvrir: ({ id }) => fiche(trouver(id)),
    compter: () => {
      const f = fenetre('Compter le stock', html`<p>Notez les paquets entamés ou fermés que vous voyez.</p><form data-f="ok" class="comptage">${d.articles.map((a) => html`<label for="n${a.id}">${a.nom}</label><input id="n${a.id}" name="${a.id}" type="number" inputmode="numeric" min="0" max="9999" value="${a.total}" required>`)}<div class="pied-fen"><button class="bouton grand">Enregistrer le comptage</button></div></form>`, {
        ok: async (x) => { for (const a of d.articles) if (Number(x[a.id]) !== a.total) await api('POST', url(`/articles/${a.id}/compter`), { quantite: Number(x[a.id]) }); await finir(f, 'Comptage enregistré.'); } });
    },
    verifier: () => {
      const manques = d.articles.filter((a) => a.manque), perimes = d.articles.filter((a) => a.perimes), l = (t, v) => (v.length ? html`<p class="etiquette attention">${t} : ${v.map((a) => a.nom).join(', ')}.</p>` : '');
      const f = fenetre('Vérifier la pharmacie', html`<p>Ouvrez la trousse et cochez ce que vous constatez. Une case non cochée est notée comme « à corriger ».</p>${l('Périmé, à retirer avant de signer', perimes)}${l('À racheter', manques)}${perimes.length || manques.length ? html`<p class="note">Si ces quantités sont fausses, corrigez-les d’abord. Sinon elles figureront dans la vérification.</p>` : ''}
        <form data-f="ok"><fieldset class="simple"><legend>Ce que je constate</legend>${d.referentiel.regles.map((t, i) => html`<label class="radio"><input type="checkbox" name="r" value="${i}"> ${t}</label>`)}</fieldset><label for="vn">Remarque (facultatif, sans nom d’enfant)</label><textarea id="vn" name="note" rows="2" maxlength="500"></textarea><button class="bouton">Signer la vérification</button></form>`, {
        ok: async (x, el) => { const { prochain } = await api('POST', url('/controles'), { regles: new FormData(el).getAll('r').map(Number), note: x.note }); await finir(f, `Signé. Prochaine vérification le ${dateCourte(prochain)}.`); } });
    },
    registre: () => {
      const faux = (c) => c.constat.regles.filter((x) => !x.ok).map((x) => x.texte), dit = (c) => [...faux(c).map((t) => `À corriger : ${t.toLowerCase()}`), ...(c.constat.perimes.length ? [`Périmé : ${c.constat.perimes.join(', ')}`] : []), ...(c.constat.manques.length ? [`À racheter : ${c.constat.manques.join(', ')}`] : []), ...(c.constat.note ? [c.constat.note] : [])];
      const f = fenetre('Vérifications signées', html`<div class="pdf"></div><ol class="journal">${d.controles.map((c) => html`<li><b>${dateCourte(c.le)}</b>, par ${c.par}${dit(c).length ? dit(c).map((t) => html`<p>${t}</p>`) : html`<p>Tout était en ordre.</p>`}</li>`)}</ol>`);
      zonePdf(f.corps.querySelector('.pdf'))({ titre: 'Vérifications de la pharmacie', creche: ctx.creche, detail: `Référentiel : ${d.referentiel.titre}. ${d.referentiel.valide ? '' : 'Non validé par un référent santé.'}`, nom: `pharmacie-${d.jour}`, colonnes: [['Date', 60], ['Signée par', 80], ['Constat', '*']], lignes: d.controles.map((c) => [dateCourte(c.le), c.par, dit(c).join('\n') || 'Tout était en ordre']) });
    },
    historique: async () => {
      const { mouvements: l } = await api('GET', url('/historique'));
      const f = fenetre('Historique', l.length ? html`<div class="pdf"></div><div class="defile"><table><thead><tr><th>Date</th><th>Article</th><th></th><th>Quantité</th><th>Par</th></tr></thead><tbody>${l.map((m) => html`<tr><td>${dateCourte(m.le.slice(0, 10))}</td><td>${m.nom}</td><td>${QUOI[m.quoi]}</td><td>${m.quantite > 0 ? '+' : '−'}${Math.abs(m.quantite)}</td><td>${m.par}</td></tr>`)}</tbody></table></div>` : html`<p class="vide">Rien n’a encore été noté.</p>`);
      if (l.length) zonePdf(f.corps.querySelector('.pdf'))({ titre: `Historique : ${RAYONS[r].toLowerCase()}`, creche: ctx.creche, detail: 'Les 300 derniers mouvements.', nom: `stock-${r}-${d.jour}`, colonnes: [['Date', 60], ['Article', '*'], ['Mouvement', 70], ['Quantité', 50], ['Par', 80]], lignes: l.map((m) => [dateCourte(m.le.slice(0, 10)), m.nom, QUOI[m.quoi], (m.quantite > 0 ? '+' : '') + m.quantite, m.par]) });
    },
  });

  function choisir(liste) {
    const f = fenetre('Votre liste', html`<p class="note">Décochez ce qui ne vous sert pas et ajustez le minimum${pharmacie ? '' : ', en paquets'}. Tout reste modifiable.</p><form data-f="ok"><ul class="reglage-taches">${liste.map((a, i) => html`<li><label class="radio"><input type="checkbox" name="c${i}" checked> <span><b>${a.nom}</b></span></label><input class="court" type="number" inputmode="numeric" name="m${i}" min="0" max="999" value="${a.minimum}" aria-label="Minimum : ${a.nom}" required></li>`)}</ul><div class="pied-fen"><button class="bouton grand">Créer la liste</button></div></form>`, {
      ok: async (x) => { const articles = liste.flatMap((a, i) => (x[`c${i}`] ? [{ nom: a.nom, minimum: Number(x[`m${i}`]) }] : [])); if (!articles.length) throw new Error('Gardez au moins un article.'); await api('POST', url('/articles'), { articles }); await finir(f, 'Liste créée. Notez maintenant ce que vous avez.'); } });
  }
  function editer(a) {
    const f = fenetre(a ? 'Modifier l’article' : 'Nouvel article', html`<form data-f="ok"><label for="an">Nom</label><input id="an" name="nom" maxlength="100" value="${a?.nom ?? ''}" required placeholder="${pharmacie ? 'Compresses stériles' : 'Couches taille 4'}"><label for="am">Toujours en avoir au moins${pharmacie ? '' : ' (en paquets)'}</label><input id="am" name="minimum" type="number" inputmode="numeric" min="0" max="999" value="${a?.minimum ?? 1}" required><div class="actions"><button class="bouton">Enregistrer</button>${a ? html`<button type="button" class="texte" data-a="retirer">Retirer de la liste</button>` : ''}</div></form>`, {
      ok: async (x) => { const v = { nom: x.nom, minimum: Number(x.minimum) }; await (a ? api('PATCH', url(`/articles/${a.id}`), v) : api('POST', url('/articles'), { articles: [v] })); await finir(f, 'Enregistré.'); },
      retirer: async () => { if (!await confirmer('Retirer cet article ?', 'Il disparaît de la liste. Son historique reste.', 'Retirer')) return; await api('DELETE', url(`/articles/${a.id}`)); await finir(f, 'Article retiré.'); } });
  }
  function fiche(a) {
    const f = fenetre(a.nom, html`<p class="etiquette ${etat(a)[0]}">${unite(a.total)} en stock${a.minimum ? `, minimum ${a.minimum}` : ''}${a.autonomie != null ? `. Environ ${pluriel(a.autonomie, 'jour')} d’avance` : ''}</p>
      ${a.lots.some((l) => l.limite) ? html`<ul class="achats">${a.lots.filter((l) => l.limite).map((l) => html`<li><b>${unite(l.quantite)}</b><span>${l.jours < 0 ? 'périmé depuis le' : 'jusqu’au'} ${dateCourte(l.limite)}</span><button class="${l.jours < 0 ? 'bouton petit' : 'texte'}" data-a="jeter" data-id="${l.id}">Jeté</button></li>`)}</ul>` : ''}
      ${a.total ? html`<form data-f="sortie" class="bloc-form"><h3>J’en prends</h3>${PAS(1, a.total)}<button class="bouton">${pharmacie ? 'Noter comme utilisé' : 'Sortir du stock'}</button></form>` : ''}
      <form data-f="entree" class="bloc-form"><h3>J’en range</h3>${PAS(1)}${pharmacie ? html`<label for="el">Date limite, si elle est écrite dessus</label><input id="el" name="limite" type="date">` : ''}<button class="bouton doux">Ajouter au stock</button></form>
      ${d.gere ? html`<button class="texte" data-a="modifier">Modifier l’article</button>` : ''}`, {
      pas, modifier: () => { f.fermer(); editer(a); },
      sortie: async (x) => { await api('POST', url(`/articles/${a.id}/sortie`), { quantite: Number(x.quantite) }); await finir(f, 'Stock mis à jour.'); },
      entree: async (x) => { await api('POST', url(`/articles/${a.id}/entree`), { quantite: Number(x.quantite), limite: x.limite || null }); await finir(f, 'Ajouté au stock.'); },
      jeter: async ({ id }) => { await api('POST', url(`/articles/${a.id}/jeter`), { lot: id }); await finir(f, 'Noté comme jeté.'); },
    });
  }
}

/** Accueil : ce qui attend la personne responsable, et les stocks sans responsable pour la direction. */
export function tuilesStocks(rayons, gere) {
  const dire = (x) => (x.perimes ? ['urgent', `${pluriel(x.perimes, 'article périmé', 'articles périmés')}`] : x.controle?.a_faire ? ['attention', 'Vérification à faire'] : x.manques ? ['attention', `${pluriel(x.manques, 'article')} à racheter`] : ['', x.utilise ? 'En ordre' : 'Liste à créer']);
  const libres = rayons.filter((x) => !x.responsable);
  return html`${rayons.filter((x) => x.id !== 'repas' && (x.moi || (gere && dire(x)[0]))).map((x) => { const [c, t] = dire(x); return html`<a class="etat-jour ${c}" href="#stocks.${x.id}">${ico('stock')}<span><b>${RAYONS[x.id]} : ${t.toLowerCase()}</b><small>${x.moi ? 'Vous en êtes responsable' : x.responsable ? `Responsable : ${x.responsable.prenom}` : 'Sans responsable'}</small></span>${ico('suite')}</a>`; })}
    ${gere && libres.length ? html`<a class="etat-jour attention" href="#stocks.${libres[0].id}">${ico('equipe')}<span><b>${pluriel(libres.length, 'stock')} sans responsable</b><small>${libres.map((x) => RAYONS[x.id]).join(', ')}</small></span>${ico('suite')}</a>` : ''}`;
}
