// Suivi du nettoyage et de la désinfection.
import { afficher, api, bulle, confirmer, dateCourte, dateFr, fenetre, heure, html, ico, jourLocal, message, pluriel } from './outils.js';
import { zonePdf } from './pdf.js';

// Point de départ à adapter au plan de nettoyage de la crèche. Les produits et dosages restent ceux de son protocole.
export const MODELE = [
  ['Change', 'Plan de change', 'Après chaque enfant. On signe pour la matinée, puis pour l’après-midi.', 'jour', 2],
  ['Change', 'Poubelle à couches vidée', '', 'jour', 2],
  ['Sanitaires', 'Petits pots, toilettes et lavabos', '', 'jour', 2],
  ['Repas', 'Tables et chaises hautes', 'Après le déjeuner et après le goûter.', 'jour', 2],
  ['Repas', 'Sol de l’espace repas', '', 'jour', 1],
  ['Cuisine', 'Plans de travail et évier', '', 'jour', 2],
  ['Cuisine', 'Température du frigo', 'Matin et soir.', 'jour', 2, 'Température (°C)'],
  ['Jeux', 'Jouets portés à la bouche', 'Mis de côté au fil de la journée, lavés le soir.', 'jour', 1],
  ['Tous les espaces', 'Poignées et interrupteurs', '', 'jour', 1],
  ['Tous les espaces', 'Sols', '', 'jour', 1],
  ['Sommeil', 'Draps et turbulettes lavés', 'Aussitôt s’ils sont souillés.', 'semaine', 1],
  ['Jeux', 'Tapis, coussins et textiles', '', 'semaine', 1],
  ['Cuisine', 'Intérieur du frigo', '', 'semaine', 1],
  ['Sommeil', 'Lits et matelas', '', 'mois', 1],
  ['Jeux', 'Grands jeux et étagères', '', 'mois', 1],
].map(([zone, nom, consigne, frequence, fois, releve = '']) => ({ zone, nom, consigne, frequence, fois, releve }));
const FREQ = { jour: 'Aujourd’hui', semaine: 'Cette semaine', mois: 'Ce mois-ci' };

export async function ecranHygiene(page, ctx) {
  const url = (s = '') => `${ctx.base}/hygiene${s}`, d = await api('GET', url()), recharger = () => ecranHygiene(page, ctx);
  const jour = d.taches.filter((t) => t.frequence === 'jour'), total = jour.reduce((t, x) => t + x.fois, 0), faits = jour.reduce((t, x) => t + Math.min(x.fois, x.passages.length), 0);
  const tache = (t) => {
    const n = t.passages.length, fini = n >= t.fois;
    return html`<li class="tache ${fini ? 'finie' : ''}"><div class="quoi"><b>${t.nom}</b>${t.consigne ? html`<small>${t.consigne}</small>` : ''}
        ${t.passages.map((p) => html`<span class="signature">${ico('ok')} ${p.par}, ${t.frequence === 'jour' ? heure(p.le) : dateFr(p.jour)}${p.remarque ? html` : ${p.remarque}${t.releve.includes('°C') ? ' °C' : ''}` : ''}${p.amoi && ctx.signer ? html` <button class="texte" data-a="annuler" data-id="${p.id}">Annuler</button>` : ''}</span>`)}</div>
      ${ctx.signer ? html`<button class="cocher" data-a="signer" data-id="${t.id}" aria-label="${fini ? 'Signer un passage de plus' : 'Signer'} : ${t.nom}">${fini ? ico('ok') : html`<span>Fait</span>`}${t.fois > 1 ? html`<small>${n}/${t.fois}</small>` : ''}</button>` : html`<span class="compte">${n}/${t.fois}</span>`}</li>`;
  };
  const bloc = (f) => {
    const l = d.taches.filter((t) => t.frequence === f); if (!l.length) return '';
    return html`<section class="frequence"><h2>${FREQ[f]}</h2>${[...new Set(l.map((t) => t.zone))].map((z) => html`<div class="zone"><h3>${z}</h3><ul>${l.filter((t) => t.zone === z).map(tache)}</ul></div>`)}</section>`;
  };
  const signer = async (tache, remarque = '') => { await api('POST', url('/passages'), { tache, remarque }); const y = scrollY; await recharger(); scrollTo(0, y); };
  afficher(page, html`<header class="titre"><h1>Nettoyage et désinfection</h1>${total ? html`<div class="jauge grande" role="img" aria-label="${faits} passages sur ${total}"><i style="width:${(faits / total) * 100}%"></i><span>${faits >= total ? 'Tout est fait pour aujourd’hui' : `${faits} sur ${total} aujourd’hui`}</span></div>` : ''}</header>
    ${d.taches.length ? html`${bloc('jour')}${bloc('semaine')}${bloc('mois')}` : html`${bulle(ctx.mascotte, html`<p>${ctx.gere ? 'La liste est vide. Je vous propose un modèle de 15 tâches courantes, à adapter à votre plan de nettoyage.' : 'La liste des tâches n’est pas encore prête. Votre directrice ou Edith peut la créer.'}</p>`)}${ctx.gere ? html`<button class="bouton grand" data-a="modele">Partir du modèle</button>` : ''}`}
    <div class="outils">${ctx.gere ? html`<button class="bouton doux" data-a="regler">${ico('reglage')} Régler les tâches</button>` : ''}<button class="bouton doux" data-a="registre">${ico('audit')} Registre</button></div>`, {
    signer: async ({ id }) => {
      const t = d.taches.find((x) => x.id === id);
      if (!t.releve) return signer(id);
      const f = fenetre(t.nom, html`<form data-f="ok"><label for="rel">${t.releve}</label><input id="rel" name="r" required maxlength="20" ${t.releve.includes('°C') ? html`type="number" step="0.1" inputmode="decimal"` : ''} autofocus><button class="bouton">Signer</button></form>`, { ok: async ({ r }) => { await signer(id, r); f.fermer(); } });
    },
    annuler: async ({ id }) => { await api('DELETE', url(`/passages/${id}`), {}); await recharger(); message('Signature annulée.'); },
    modele: async () => { await api('POST', url('/taches'), { taches: MODELE }); await recharger(); message('Liste créée. Adaptez-la avec « Régler les tâches ».'); },
    regler: () => regler(), registre: () => registre(),
  });

  function regler() {
    const f = fenetre('Régler les tâches', html`<ul class="reglage-taches">${d.taches.map((t) => html`<li><span><b>${t.nom}</b><small>${t.zone}, ${t.fois > 1 ? `${t.fois} fois ` : ''}${{ jour: 'par jour', semaine: 'par semaine', mois: 'par mois' }[t.frequence]}</small></span><button class="texte" data-a="retirer" data-id="${t.id}">Retirer</button></li>`)}</ul>
      <h3>Ajouter une tâche</h3><form data-f="ajouter"><label for="tz">Espace</label><input id="tz" name="zone" list="zones" required maxlength="60"><datalist id="zones">${[...new Set(MODELE.concat(d.taches).map((t) => t.zone))].map((z) => html`<option value="${z}">`)}</datalist>
      <label for="tn">Tâche</label><input id="tn" name="nom" required maxlength="120"><label for="tc">Consigne (facultatif)</label><input id="tc" name="consigne" maxlength="400" placeholder="Produit, dosage, temps de contact">
      <div class="deux"><div><label for="tf">Rythme</label><select id="tf" name="frequence"><option value="jour">Chaque jour</option><option value="semaine">Chaque semaine</option><option value="mois">Chaque mois</option></select></div><div><label for="tk">Nombre de fois</label><input id="tk" name="fois" type="number" min="1" max="8" value="1" required></div></div>
      <label for="tr">À noter en signant (facultatif)</label><input id="tr" name="releve" maxlength="60" placeholder="Température (°C)"><button class="bouton">Ajouter</button></form>`, {
      ajouter: async (x) => { await api('POST', url('/taches'), { taches: [{ ...x, fois: Number(x.fois) }] }); f.fermer(); await recharger(); message('Tâche ajoutée.'); },
      retirer: async ({ id }) => { if (!await confirmer('Retirer cette tâche ?', 'Elle disparaît de la liste. Les passages déjà signés restent dans le registre.', 'Retirer')) return; await api('DELETE', url(`/taches/${id}`), {}); f.fermer(); await recharger(); },
    });
  }
  function registre() {
    const f = fenetre('Registre', html`<form class="periode" data-f="voir"><label>Du<input type="date" name="du" value="${jourLocal(-30)}" required></label><label>au<input type="date" name="au" value="${jourLocal()}" required></label><button class="bouton doux">Afficher</button></form><div class="pdf"></div><div class="defile"></div>`, {
      voir: async ({ du, au }) => {
        const { passages } = await api('GET', url(`/registre/${du}/${au}`));
        afficher(f.corps.querySelector('.defile'), passages.length ? html`<p class="note">${pluriel(passages.length, 'passage')} du ${dateCourte(du)} au ${dateCourte(au)}</p><table><thead><tr><th>Jour</th><th>Heure</th><th>Espace</th><th>Tâche</th><th>Relevé</th><th>Signé par</th></tr></thead><tbody>${passages.map((p) => html`<tr><td>${dateCourte(p.jour)}</td><td>${heure(p.le)}</td><td>${p.zone}</td><td>${p.nom}</td><td>${p.remarque}</td><td>${p.par}</td></tr>`)}</tbody></table>` : html`<p class="vide">Aucun passage signé sur cette période.</p>`);
        // Sur papier, une ligne par tâche et par jour, avec toutes ses signatures : le registre reste court.
        const lignes = [], jours = [...new Set(passages.map((p) => p.jour))];
        for (const j of jours) {
          lignes.push([dateFr(j, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })]);
          const parTache = new Map();
          for (const p of passages.filter((x) => x.jour === j).reverse()) { const c = `${p.zone}\n${p.nom}`; parTache.set(c, [...(parTache.get(c) ?? []), `${p.par} à ${heure(p.le)}${p.remarque ? ` (${p.remarque})` : ''}`]); }
          for (const [c, s] of [...parTache].sort(([a], [b]) => a.localeCompare(b, 'fr'))) lignes.push([...c.split('\n'), s.join(', ')]);
        }
        pdf({ titre: 'Registre de nettoyage et de désinfection', creche: ctx.creche, detail: `Du ${dateCourte(du)} au ${dateCourte(au)}, ${pluriel(passages.length, 'passage signé', 'passages signés')}.`, nom: `registre-nettoyage-${du}-${au}`, colonnes: [['Espace', 95], ['Tâche', '*'], ['Signé par', '*']], lignes });
      },
    });
    const pdf = zonePdf(f.corps.querySelector('.pdf'));
    f.corps.querySelector('form').requestSubmit();
  }
}
