// Réception et stocks. Sert à l'équipe (base « equipe ») et à l'administration (base « admin/creches/<id> »).
import { afficher, api, bulle, confirmer, dateCourte, dateFr, fenetre, html, ico, jourLocal, message, pluriel } from './outils.js';
import { zonePdf } from './pdf.js';

const LIEUX = { frigo: 'Frigo', congelateur: 'Congélateur', reserve: 'Réserve' };
const echeance = (p) => {
  const quoi = p.limite_ouvert && p.limite_ouvert <= p.limite ? 'Ouvert' : p.type_date;
  const n = p.jours;
  return n < 0 ? `${quoi} dépassée`.replace('Ouvert dépassée', 'Ouvert depuis trop longtemps') : n === 0 ? 'Aujourd’hui' : n === 1 ? 'Demain' : n < 7 ? `Dans ${n} jours` : dateFr(p.limite_reelle, { day: 'numeric', month: 'short', year: n > 300 ? 'numeric' : undefined });
};
// Une DLC ou une date après ouverture dépassée impose de jeter. Une DDM dépassée demande une vérification.
const aJeter = (p) => p.jours < 0 && !(p.type_date === 'DDM' && !p.limite_ouvert);
const urgence = (p) => (aJeter(p) ? 'urgent' : p.jours <= 2 ? 'attention' : '');

export async function ecranStock(page, ctx) {
  const url = (s = '') => `${ctx.base}/stock${s}`;
  const [d, ia] = await Promise.all([api('GET', url()), ctx.lecture ? api('GET', 'equipe/lecture') : { active: false }]);
  const recharger = () => ecranStock(page, ctx);
  let lieu = '', cherche = '';
  const carte = (p) => html`<li><button class="produit ${urgence(p)}" data-a="ouvrir" data-id="${p.id}"><span class="nom"><b>${p.produit}</b><small>${[p.marque, p.lot && `lot ${p.lot}`, LIEUX[p.emplacement]].filter(Boolean).join(', ')}</small></span><span class="date">${echeance(p)}</span><span class="qte">${p.quantite}</span></button></li>`;
  const groupe = (titre, liste, classe = '') => (liste.length ? html`<section class="groupe ${classe}"><h2>${titre} <span>${liste.length}</span></h2><ul>${liste.map(carte)}</ul></section>` : '');
  const liste = () => {
    const q = cherche.toLowerCase(), v = d.produits.filter((p) => (!lieu || p.emplacement === lieu) && (!q || [p.produit, p.marque, p.fournisseur, p.lot].join(' ').toLowerCase().includes(q)));
    if (!v.length) return html`<p class="vide">${d.produits.length ? 'Aucun produit ne correspond.' : ''}</p>`;
    const reste = v.filter((p) => p.jours > 2);
    return html`${groupe('À jeter maintenant', v.filter(aJeter), 'urgent')}${groupe('Date de durabilité dépassée : à vérifier', v.filter((p) => p.jours < 0 && !aJeter(p)), 'attention')}${groupe('À utiliser en premier', v.filter((p) => p.jours >= 0 && p.jours <= 2), 'attention')}${groupe('Cette semaine', reste.filter((p) => p.jours < 7))}${groupe('Plus tard', reste.filter((p) => p.jours >= 7))}`;
  };
  const manque = d.seuils.filter((s) => s.manque);
  afficher(page, html`<header class="titre"><h1>Stocks</h1></header>
    <div class="reception">${ia.active ? html`<label class="bouton grand photo">${ico('photo')} Photographier la livraison<input type="file" accept="image/*" multiple data-c="photos"></label>` : ''}
      <button class="bouton ${ia.active ? 'doux' : 'grand'}" data-a="saisir">${ico('plus')} Ajouter à la main</button>
      ${ia.active ? html`<small>Bons de livraison ou étiquettes, quatre photos à la fois. Il vous reste ${pluriel(Math.min(ia.jour, ia.mois), 'lecture')} aujourd’hui, ${ia.mois} pour la crèche ce mois-ci.</small>` : ctx.lecture ? html`<small>La lecture automatique des photos n’est pas activée.</small>` : ''}</div>
    ${d.produits.length ? html`<div class="filtres"><label class="recherche">${ico('chercher')}<input type="search" data-i="chercher" placeholder="Produit, marque ou numéro de lot" aria-label="Rechercher"></label>
      <div class="puces" role="group" aria-label="Emplacement">${[['', 'Tout'], ...Object.entries(LIEUX)].map(([v, t]) => html`<button data-a="lieu" data-v="${v}" aria-pressed="${v === ''}">${t}</button>`)}</div></div>`
      : bulle(ctx.mascotte, html`<p>Le stock est vide. Enregistrez une première livraison : je surveillerai les dates pour vous.</p>`)}
    <div id="liste">${liste()}</div>
    ${d.seuils.length || ctx.gere ? html`<section class="bloc"><div class="entete"><h2>À racheter</h2>${ctx.gere ? html`<button class="texte" data-a="seuil">Fixer un minimum</button>` : ''}</div>
      ${manque.length ? html`<ul class="achats">${manque.map((s) => html`<li><b>${s.produit}</b><span>il en reste ${s.reste}, minimum ${s.minimum}</span></li>`)}</ul>` : html`<p class="note">${d.seuils.length ? 'Tous les minimums sont respectés.' : 'Fixez un minimum pour les produits à ne jamais manquer.'}</p>`}</section>` : ''}
    <button class="texte" data-a="historique">${ico('audit')} Historique et recherche de lot</button>`, {
    lieu: ({ v }, b) => { lieu = v; b.parentNode.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); afficher(page.querySelector('#liste'), liste()); },
    chercher: (c) => { cherche = c.value.trim(); afficher(page.querySelector('#liste'), liste()); },
    saisir: () => reception([vierge()], false),
    photos: async (c) => {
      const fichiers = [...c.files]; c.value = ''; if (!fichiers.length) return;
      if (fichiers.length > 4) message('Quatre photos au maximum : seules les quatre premières sont lues.', true);
      const f = fenetre('Lecture en cours', bulle(ctx.mascotte, html`<p>Je lis les étiquettes. Cela prend souvent moins d’une minute.</p>`));
      try {
        const images = await Promise.all(fichiers.slice(0, 4).map(reduire));
        const { produits } = await api('POST', 'equipe/lecture', { images });
        f.fermer();
        if (!produits.length) return message('Aucun produit lisible sur ces photos. Rapprochez-vous de l’étiquette, ou saisissez à la main.', true);
        reception(produits.map((p) => ({ ...vierge(), ...p, ia: true, verifie: false })), true, images);
      } catch (e) { f.fermer(); throw e; }
    },
    ouvrir: ({ id }) => fiche(d.produits.find((p) => p.id === id)),
    seuil: () => {
      // Produits déjà reçus, même épuisés, et ceux qui ont déjà un minimum.
      const noms = new Map(d.connus.map((p) => [p.produit.toLowerCase(), p.produit])); for (const s of d.seuils) if (!noms.has(s.produit.toLowerCase())) noms.set(s.produit.toLowerCase(), s.produit);
      const fixe = (nom) => d.seuils.find((s) => s.produit.toLowerCase() === nom.toLowerCase());
      const detail = (nom) => { const n = d.produits.filter((p) => p.jours >= 0 && p.produit.toLowerCase() === nom.toLowerCase()).reduce((t, p) => t + p.quantite, 0), s = fixe(nom); return `${nom} (${n || 'aucun'} en stock${s ? `, minimum ${s.minimum}` : ''})`; };
      const f = fenetre('Quantité minimale', html`<form data-f="ok"><label for="sc">Produit</label><select id="sc" name="choix" data-c="choisir" required><option value="">Choisir un produit</option>${[...noms.values()].sort((a, b) => a.localeCompare(b, 'fr')).map((n) => html`<option value="${`p:${n}`}">${detail(n)}</option>`)}<option value="autre">Un autre produit…</option></select>
        <div class="autre" hidden><label for="sp">Nom du produit</label><input id="sp" name="produit" maxlength="100"></div>
        <label for="sm">Toujours en avoir au moins</label><div class="pas"><button type="button" class="rond" data-a="pas" data-v="-1" aria-label="Moins">−</button><input id="sm" name="minimum" type="number" inputmode="numeric" min="0" max="999" value="5" required><button type="button" class="rond" data-a="pas" data-v="1" aria-label="Plus">+</button></div><p class="note">Mettez 0 pour ne plus suivre ce produit.</p><button class="bouton">Enregistrer</button></form>`, {
        choisir: (c) => { const autre = c.value === 'autre', bloc = f.corps.querySelector('.autre'); bloc.hidden = !autre; bloc.querySelector('input').required = autre; f.corps.querySelector('#sm').value = fixe(c.value.slice(2))?.minimum ?? 5; },
        pas: ({ v }) => { const c = f.corps.querySelector('#sm'); c.value = Math.min(999, Math.max(0, (Number(c.value) || 0) + Number(v))); },
        ok: async (x) => { await api('PUT', url('/seuil'), { produit: x.choix === 'autre' ? x.produit : x.choix.slice(2), minimum: Number(x.minimum) }); f.fermer(); message(Number(x.minimum) ? 'Minimum enregistré.' : 'Ce produit n’est plus suivi.'); await recharger(); },
      });
    },
    historique: async () => {
      const { sorties } = await api('GET', url('/historique'));
      const choisir = (q) => sorties.filter((s) => [s.produit, s.marque, s.lot, s.fournisseur].join(' ').toLowerCase().includes(q)), motif = (s) => (s.motif === 'jete' ? 'Jeté' : 'Utilisé');
      const lignes = (q) => { const v = choisir(q); return v.length ? html`<table><thead><tr><th>Sorti le</th><th>Produit</th><th>Lot</th><th>Date limite</th><th>Qté</th><th>Motif</th><th>Par</th></tr></thead><tbody>${v.map((s) => html`<tr><td>${dateCourte(s.le.slice(0, 10))}</td><td>${s.produit}${s.marque ? `, ${s.marque}` : ''}</td><td>${s.lot || 'non noté'}</td><td>${s.type_date} ${dateCourte(s.limite)}</td><td>${s.quantite}</td><td>${motif(s)}</td><td>${s.par}</td></tr>`)}</tbody></table>` : html`<p class="vide">Aucune sortie trouvée.</p>`; };
      const f = fenetre('Historique des produits', html`<p class="note">En cas de rappel produit, cherchez le numéro de lot ici et dans le stock. Les 300 dernières sorties sont affichées.</p><label class="recherche">${ico('chercher')}<input type="search" data-i="filtrer" placeholder="Numéro de lot, produit" aria-label="Rechercher"></label><div class="pdf"></div><div class="defile">${lignes('')}</div>`, {
        filtrer: (c) => { const q = c.value.trim(); afficher(f.corps.querySelector('.defile'), lignes(q.toLowerCase())); montrerPdf(q, 500); },
      });
      const pdf = zonePdf(f.corps.querySelector('.pdf')), montrerPdf = (q, delai) => {
        const v = choisir(q.toLowerCase());
        pdf({ titre: 'Historique des produits sortis du stock', creche: ctx.creche, detail: `${pluriel(v.length, 'sortie')}${v.length ? `, du ${dateCourte(v.at(-1).le.slice(0, 10))} au ${dateCourte(v[0].le.slice(0, 10))}` : ''}${q ? `, recherche « ${q} »` : ''}.`, nom: `historique-stock-${jourLocal()}`,
          colonnes: [['Sorti le', 48], ['Produit', '*'], ['Lot', 60], ['Reçu le', 48], ['Date limite', 68], ['Qté', 22], ['Motif', 34], ['Par', 50]],
          lignes: v.map((s) => [dateCourte(s.le.slice(0, 10)), `${s.produit}${s.marque ? `, ${s.marque}` : ''}`, s.lot || 'non noté', dateCourte(s.recu_le.slice(0, 10)), `${s.type_date} ${dateCourte(s.limite)}`, s.quantite, motif(s), s.par]) }, delai);
      };
      montrerPdf('');
    },
  });

  function fiche(p) {
    let n = 1; const jeter = aJeter(p);
    // Seul le chiffre change : redessiner toute la fenêtre à chaque appui la faisait sauter.
    const compter = (x) => { n = Math.min(p.quantite, Math.max(1, n + x)); const z = f.corps.querySelector('.pas'); z.querySelector('b').textContent = n; z.querySelector('[data-a=moins]').disabled = n <= 1; z.querySelector('[data-a=plus]').disabled = n >= p.quantite; };
    const f = fenetre(p.produit, '', {}); const montrer = () => f.maj(html`
      <p class="etiquette ${urgence(p)}">${jeter ? `${echeance(p)} : ce produit ne doit plus être servi.` : `${p.type_date} ${dateFr(p.limite)}${p.ouvert_le ? `, ouvert le ${dateFr(p.ouvert_le)}, à finir le ${dateFr(p.limite_reelle)} au plus tard` : ''}`}</p>
      <dl><dt>Marque</dt><dd>${p.marque || 'non notée'}</dd><dt>Lot</dt><dd>${p.lot || 'non noté'}</dd><dt>Fournisseur</dt><dd>${p.fournisseur || 'non noté'}</dd><dt>Reçu</dt><dd>le ${dateFr(p.recu_le.slice(0, 10))} par ${p.recu_par}${p.temperature != null ? html`, à ${String(p.temperature).replace('.', ',')} °C` : ''}</dd><dt>Rangé</dt><dd>${LIEUX[p.emplacement]}</dd></dl>
      <div class="pas"><span>Quantité</span><button class="rond" data-a="moins" aria-label="Moins" disabled>−</button><b aria-live="polite">${n}</b><button class="rond" data-a="plus" aria-label="Plus" ${p.quantite <= 1 ? html`disabled` : ''}>+</button><small>sur ${p.quantite}</small></div>
      <div class="actions">${jeter ? '' : html`<button class="bouton" data-a="sortir" data-m="utilise">Utilisé</button>`}<button class="bouton ${jeter ? '' : 'doux'}" data-a="sortir" data-m="jete">Jeté</button>${jeter || p.ouvert_le ? '' : html`<button class="bouton doux" data-a="ouvert">Je viens de l’ouvrir</button>`}</div>`, {
      moins: () => compter(-1), plus: () => compter(1),
      sortir: async ({ m }) => { await api('POST', url(`/${p.id}/sortir`), { motif: m, quantite: n }); f.fermer(); message(m === 'jete' ? 'Noté comme jeté.' : 'Stock mis à jour.'); await recharger(); },
      ouvert: () => f.maj(html`<p>Combien de jours peut-on le garder après ouverture ? Regardez l’étiquette ou le protocole de votre crèche.</p><div class="puces grandes">${[0, 1, 2, 3, 5, 7].map((j) => html`<button data-a="jours" data-j="${j}">${j ? pluriel(j, 'jour') : 'Le jour même'}</button>`)}</div>`, {
        jours: async ({ j }) => { await api('POST', url(`/${p.id}/ouvrir`), { jours: Number(j) }); f.fermer(); message('Ouverture notée, je surveille la nouvelle date.'); await recharger(); },
      }),
    }); montrer();
  }

  function vierge() { return { produit: '', marque: '', fournisseur: '', lot: '', type_date: 'DLC', limite: '', quantite: 1, emplacement: 'frigo', temperature: '', a_verifier: [], verifie: true }; }

  function reception(produits, ia, images = []) {
    const f = fenetre(ia ? 'Vérifiez avant d’enregistrer' : 'Nouveau produit', '');
    const doute = (p, c) => p.ia && !p.verifie && (p.a_verifier.includes(c) || (['limite', 'type_date', 'lot'].includes(c) && !p[c]));
    const ch = (p, i, c, titre, type = 'text', plus = '') => html`<label class="${doute(p, c) ? 'doute' : ''}">${titre}<input type="${type}" data-i="saisie" data-n="${i}" data-c2="${c}" value="${p[c]}" ${plus}></label>`;
    const montrer = () => {
      const restent = produits.filter((p) => !p.verifie).length;
      f.maj(html`${ia ? html`${bulle(ctx.mascotte, html`<p>J’ai trouvé ${pluriel(produits.length, 'produit')}. Je peux me tromper : comparez chaque ligne avec l’étiquette, surtout la date et le lot.</p>`)}<div class="photos-lues">${images.map((x, i) => html`<button data-a="zoom" data-i2="${i}" aria-label="Agrandir la photo ${i + 1}"><img src="${x}" alt="Photo ${i + 1}"></button>`)}</div>` : ''}
        ${produits.map((p, i) => html`<fieldset class="recu ${p.ia ? (p.verifie ? 'verifie' : 'attente') : ''}"><legend>${p.produit || `Produit ${i + 1}`}</legend>
          ${!p.ia && d.connus.length ? html`<label class="reprise">Déjà reçu ici ?<select data-c="reprendre" data-n="${i}"><option value="">Non, nouveau produit</option>${d.connus.map((x, k) => html`<option value="${k}" ${x.produit === p.produit ? html`selected` : ''}>${x.produit}${x.marque ? `, ${x.marque}` : ''}</option>`)}</select></label>` : ''}
          ${ch(p, i, 'produit', 'Produit')}${ch(p, i, 'marque', 'Marque')}${ch(p, i, 'fournisseur', 'Fournisseur')}${ch(p, i, 'lot', 'Numéro de lot')}
          <div class="date-limite ${doute(p, 'type_date') ? 'doute' : ''}"><div class="puces" role="group" aria-label="Type de date">${[['DLC', 'DLC, à consommer jusqu’au'], ['DDM', 'DDM, de préférence avant']].map(([v, t]) => html`<button type="button" data-a="type" data-n="${i}" data-v="${v}" aria-pressed="${p.type_date === v}">${t}</button>`)}</div>${ch(p, i, 'limite', 'Date limite', 'date')}</div>
          ${p.limite && p.limite < jourLocal() ? html`<p class="etiquette urgent">Cette date est déjà passée. Vérifiez l’étiquette ou refusez le produit.</p>` : ''}
          ${ch(p, i, 'quantite', 'Quantité', 'number', html`min="1" max="999" inputmode="numeric"`)}${ch(p, i, 'temperature', 'Température à réception, °C (facultatif)', 'number', html`step="0.1"`)}
          <div class="puces" role="group" aria-label="Rangement">${Object.entries(LIEUX).map(([v, t]) => html`<button type="button" data-a="lieu" data-n="${i}" data-v="${v}" aria-pressed="${p.emplacement === v}">${t}</button>`)}</div>
          <div class="actions">${p.ia ? html`<button type="button" class="bouton ${p.verifie ? 'doux' : ''}" data-a="verifier" data-n="${i}">${p.verifie ? html`${ico('ok')} Vérifié` : 'C’est juste, je valide'}</button>` : ''}${produits.length > 1 ? html`<button type="button" class="texte" data-a="retirer" data-n="${i}">Retirer</button>` : ''}</div></fieldset>`)}
        <button type="button" class="texte" data-a="encore">${ico('plus')} Ajouter un autre produit</button>
        <div class="pied-fen"><button class="bouton grand" data-a="enregistrer" ${restent ? html`disabled` : ''}>${restent ? `Encore ${restent} à vérifier` : `Entrer ${pluriel(produits.length, 'produit')} en stock`}</button></div>`, {
        saisie: (c, x) => { const p = produits[x.n]; p[x.c2] = c.value; if (x.c2 === 'limite') { p.a_verifier = p.a_verifier.filter((y) => y !== 'limite'); } },
        type: ({ n, v }) => { garder(() => { produits[n].type_date = v; }); }, lieu: ({ n, v }) => garder(() => { produits[n].emplacement = v; }),
        verifier: ({ n }) => { const p = produits[n]; if (!p.verifie) controler(p); garder(() => { p.verifie = !p.verifie; }); },
        retirer: ({ n }) => garder(() => produits.splice(n, 1)), encore: () => garder(() => produits.push({ ...vierge(), fournisseur: produits.at(-1)?.fournisseur ?? '' })),
        reprendre: (c, { n }) => { const x = d.connus[c.value]; garder(() => Object.assign(produits[n], x ?? { produit: '', marque: '' })); },
        zoom: ({ i2 }) => fenetre('Photo', html`<img class="grande-photo" src="${images[i2]}" alt="">`),
        enregistrer: async () => {
          produits.forEach(controler);
          if (produits.some((p) => p.limite < jourLocal() && p.type_date === 'DLC') && !await confirmer('DLC déjà dépassée', 'Au moins un produit a une DLC dépassée. Il ne doit pas être servi. L’enregistrer quand même, pour garder la trace ?', 'Enregistrer')) return;
          await api('POST', url(), { produits: produits.map(({ ia: _, verifie, a_verifier, ...p }) => ({ ...p, quantite: Number(p.quantite), temperature: p.temperature === '' ? null : Number(p.temperature) })) });
          f.fermer(); message(`${pluriel(produits.length, 'produit')} en stock.`); await recharger();
        },
      });
    };
    const garder = (g) => { const y = f.corps.scrollTop; g(); montrer(); f.corps.scrollTop = y; };
    const controler = (p) => {
      const nom = p.produit || 'Un produit';
      if (!p.produit.trim()) throw new Error('Il manque le nom d’un produit.');
      if (!p.type_date) throw new Error(`${nom} : choisissez DLC ou DDM.`);
      if (!p.limite) throw new Error(`${nom} : il manque la date limite.`);
      if (!(Number(p.quantite) >= 1)) throw new Error(`${nom} : vérifiez la quantité.`);
    };
    montrer();
  }
}

// Photo réduite et sans métadonnées (ni lieu, ni date) avant tout envoi.
export async function reduire(fichier) {
  let im; try { im = await createImageBitmap(fichier, { imageOrientation: 'from-image' }); } catch { throw new Error('Cette photo ne peut pas être ouverte. Reprenez-la en JPEG.'); }
  const k = Math.min(1, 1800 / Math.max(im.width, im.height)), c = document.createElement('canvas');
  c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}
