// Documents d'Edith : sa bibliothèque de fiches, et le choix de celles que chaque crèche reçoit.
import { afficher, api, confirmer, dateCourte, dateFr, fenetre, html, ico, message, pluriel } from '../js/outils.js';
import { mettreEnForme } from '../js/texte.js';

const simple = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const themes = (l) => [...new Set(l.map((f) => f.theme))].sort((a, b) => a.localeCompare(b, 'fr'));
const lire = (x) => fenetre(x.titre, html`<article class="fiche">${mettreEnForme(x.texte)}</article>`);
const chercher = (l, q, theme) => { const mots = simple(q).split(/\s+/).filter(Boolean); return l.filter((x) => (!theme || x.theme === theme) && mots.every((m) => simple(`${x.titre} ${x.theme} ${x.texte}`).includes(m))); };
const filtres = (l) => html`<div class="deux"><label class="recherche">${ico('chercher')}<input type="search" data-i="chercher" placeholder="Titre, thème ou mot du texte" aria-label="Chercher une fiche"></label><select data-c="theme" aria-label="Thème"><option value="">Tous les thèmes</option>${themes(l).map((t) => html`<option value="${t}">${t}</option>`)}</select></div>`;

// ---------- Une crèche : quelles fiches lui transmettre ----------
export async function ecranDocuments(zone, { id, creche }) {
  const { fiches: l } = await api('GET', 'admin/fiches'), recue = (x) => x.creches.find((k) => k.id === id);
  if (!l.length) return afficher(zone, html`<section class="bloc"><h2>Aucune fiche dans votre bibliothèque</h2><p>Écrivez ou importez vos fiches, puis revenez choisir celles de ${creche}.</p><div class="actions"><a class="bouton" href="#contenus">Ouvrir mes contenus</a></div></section>`, {});
  const coches = new Set(l.filter(recue).map((x) => x.id)); let q = '', theme = '', etat = '';
  const ajouts = () => l.filter((x) => coches.has(x.id) && !recue(x)), retraits = () => l.filter((x) => !coches.has(x.id) && recue(x));
  const visibles = () => chercher(l, q, theme).filter((x) => !etat || Boolean(recue(x)) === (etat === 'oui'));
  const liste = () => { const v = visibles(); return v.length ? themes(v).map((t) => { const g = v.filter((x) => x.theme === t), tout = g.every((x) => coches.has(x.id)); return html`<section class="groupe"><div class="entete"><h2>${t} <span>${g.length}</span></h2><button class="texte" data-a="theme-entier" data-t="${t}">${tout ? 'Tout décocher' : 'Tout cocher'}</button></div>
      <ul class="choix-fiches">${g.map((x) => html`<li><label class="radio"><input type="checkbox" data-c="cocher" data-id="${x.id}" ${coches.has(x.id) ? html`checked` : ''}><span><b>${x.titre}</b><small>${recue(x) ? `Transmise le ${dateCourte(recue(x).le)}` : 'Pas transmise'}</small></span></label><button class="texte" data-a="lire" data-id="${x.id}" aria-label="Lire : ${x.titre}">Lire</button></li>`)}</ul></section>`; }) : html`<p class="vide">Aucune fiche ne correspond.</p>`; };
  const pied = () => { const a = ajouts().length, r = retraits().length; return a + r ? html`<div class="barre-envoi"><p><b>${[a && `${a} à transmettre`, r && `${r} à retirer`].filter(Boolean).join(', ')}</b></p><button class="texte" data-a="annuler">Annuler</button><button class="bouton" data-a="envoyer">${a ? 'Transmettre' : 'Retirer'}</button></div>` : ''; };
  const maj = () => { afficher(zone.querySelector('.fiches'), liste()); afficher(zone.querySelector('.envoi'), pied()); };
  const n = coches.size;
  afficher(zone, html`<section class="bloc"><div class="entete"><h2>Documents transmis</h2><p>${n} sur ${pluriel(l.length, 'fiche')}</p></div><p>Cochez les fiches utiles à l’équipe de ${creche} en ce moment. Les autres restent dans votre bibliothèque, l’équipe ne les voit pas.</p>${filtres(l)}
      <div class="puces" role="group" aria-label="État">${[['', 'Toutes'], ['oui', 'Transmises'], ['non', 'Pas transmises']].map(([v, t]) => html`<button data-a="etat" data-v="${v}" aria-pressed="${v === ''}">${t}</button>`)}</div></section>
    <div class="fiches">${liste()}</div><div class="envoi">${pied()}</div>`, {
    chercher: (c) => { q = c.value; maj(); }, theme: (c) => { theme = c.value; maj(); },
    etat: ({ v }, b) => { etat = v; b.parentNode.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); maj(); },
    cocher: (c) => { c.checked ? coches.add(c.dataset.id) : coches.delete(c.dataset.id); afficher(zone.querySelector('.envoi'), pied()); },
    'theme-entier': ({ t }) => { const g = visibles().filter((x) => x.theme === t), tout = g.every((x) => coches.has(x.id)); for (const x of g) tout ? coches.delete(x.id) : coches.add(x.id); maj(); },
    lire: ({ id: f }) => lire(l.find((x) => x.id === f)),
    annuler: () => { coches.clear(); l.filter(recue).forEach((x) => coches.add(x.id)); maj(); },
    envoyer: async () => {
      const a = ajouts(), r = retraits();
      if (r.length && !await confirmer(`Retirer ${pluriel(r.length, 'fiche')} ?`, `L’équipe de ${creche} ne pourra plus lire : ${r.map((x) => x.titre).join(', ')}.`, a.length ? 'Transmettre et retirer' : 'Retirer')) return;
      await api('PUT', `admin/creches/${id}/fiches`, { ajouter: a.map((x) => x.id), retirer: r.map((x) => x.id) });
      await ecranDocuments(zone, { id, creche }); message([a.length && pluriel(a.length, 'fiche transmise', 'fiches transmises'), r.length && pluriel(r.length, 'fiche retirée', 'fiches retirées')].filter(Boolean).join(', ') + '.');
    },
  });
}

// ---------- Contenus : la bibliothèque ----------
export async function bibliotheque(zone) {
  const [{ fiches: l }, { creches }] = await Promise.all([api('GET', 'admin/fiches'), api('GET', 'admin/creches')]), recharger = () => bibliotheque(zone); let q = '', theme = '';
  const chez = (x) => { const v = creches.filter((k) => x.creches.some((y) => y.id === k.id)); return !v.length ? 'Pas encore transmise' : v.length === creches.length && v.length > 1 ? 'Transmise à toutes vos crèches' : `Transmise à ${v.length > 3 ? `${v.length} crèches` : v.map((k) => k.nom).join(', ')}`; };
  const liste = () => { const v = chercher(l, q, theme); return v.length ? html`<ul class="membres">${v.map((x) => html`<li><span><b>${x.titre}</b><small>${x.theme}. ${chez(x)}</small></span><button class="texte" data-a="transmettre" data-id="${x.id}" aria-label="Transmettre : ${x.titre}">Transmettre</button><button class="texte" data-a="fiche" data-id="${x.id}" aria-label="Modifier : ${x.titre}">Modifier</button></li>`)}</ul>` : html`<p class="vide">Aucune fiche ne correspond.</p>`; };
  const maj = () => afficher(zone.querySelector('.fiches'), liste());
  afficher(zone, html`<section class="bloc"><div class="entete"><h2>Mes fiches${l.length ? html` <small>${l.length}</small>` : ''}</h2><button class="texte" data-a="fiche">${ico('plus')} Écrire une fiche</button></div>${l.length ? html`${l.length > 5 ? filtres(l) : ''}<div class="fiches">${liste()}</div><p class="note">Pour choisir plusieurs fiches d’un coup, ouvrez une crèche puis « Documents ».</p>` : html`<p class="note">Vos conseils, vos repères, vos protocoles types : écrivez une fiche, puis choisissez les crèches qui la reçoivent.</p>`}</section>`, {
    chercher: (c) => { q = c.value; maj(); }, theme: (c) => { theme = c.value; maj(); },
    transmettre: ({ id }) => transmettre(l.find((x) => x.id === id)),
    fiche: ({ id }) => {
      const x = l.find((y) => y.id === id) ?? { id: crypto.randomUUID(), titre: '', theme: '', texte: '', creches: [] };
      const f = fenetre(id ? 'Modifier la fiche' : 'Nouvelle fiche', html`<form data-f="ok"><label for="ft">Titre</label><input id="ft" name="titre" value="${x.titre}" required maxlength="200"><label for="fh">Thème</label><input id="fh" name="theme" list="themes" value="${x.theme}" required maxlength="80" placeholder="Repas, sommeil, hygiène…"><datalist id="themes">${themes(l).map((t) => html`<option value="${t}">`)}</datalist>
        <label for="fx">Texte</label><textarea id="fx" name="texte" rows="12" required maxlength="20000">${x.texte}</textarea><p class="note">Laissez une ligne vide entre deux paragraphes. Commencez une ligne par « # » pour un sous-titre, par « - » pour une liste.</p>
        <div class="actions"><button class="bouton">${id ? 'Enregistrer' : 'Enregistrer et choisir les crèches'}</button>${id ? html`<button type="button" class="texte" data-a="supprimer">Supprimer</button>` : ''}</div></form>`, {
        ok: async (d) => { await api('POST', 'admin/contenus', { format: 'fiches-eaje', fiches: [{ id: x.id, ...d }] }); f.fermer(); await recharger(); message('Fiche enregistrée.'); if (!id && creches.length) transmettre({ ...x, ...d }); },
        supprimer: async () => { if (await confirmer('Supprimer cette fiche ?', 'Les équipes ne pourront plus la lire.', 'Supprimer')) { await api('DELETE', `admin/contenus/fiche/${x.id}`); f.fermer(); await recharger(); } },
      });
    },
  });
  function transmettre(x) {
    const f = fenetre('Transmettre la fiche', html`<p class="retenir">${x.titre}</p>${creches.length ? html`<form data-f="ok"><fieldset class="simple"><legend>Quelles crèches la reçoivent ?</legend>${creches.map((k) => { const r = x.creches.find((y) => y.id === k.id); return html`<label class="radio"><input type="checkbox" name="k" value="${k.id}" ${r ? html`checked` : ''}><span>${k.nom}${r ? html` <small>depuis le ${dateFr(r.le)}</small>` : ''}</span></label>`; })}</fieldset>${creches.length > 1 ? html`<button type="button" class="texte" data-a="toutes">Toutes les crèches</button>` : ''}<button class="bouton">Enregistrer</button></form>` : html`<p>Créez d’abord une crèche.</p>`}`, {
      toutes: () => f.corps.querySelectorAll('[name=k]').forEach((c) => { c.checked = true; }),
      ok: async (_, el) => { const choix = new FormData(el).getAll('k'); await api('PUT', `admin/fiches/${x.id}/creches`, { creches: choix }); f.fermer(); await recharger(); message(choix.length ? `Fiche lisible dans ${pluriel(choix.length, 'crèche')}.` : 'Aucune crèche ne reçoit cette fiche.'); },
    });
  }
}

// ---------- Contenus : le référentiel de la pharmacie ----------
export async function reglagePharmacie(zone) {
  const { referentiel: r } = await api('GET', 'admin/pharmacie'), lignes = (v) => v.split('\n').map((x) => x.trim()).filter(Boolean);
  afficher(zone, html`<section class="bloc"><div class="entete"><h2>Référentiel de la pharmacie</h2><button class="texte" data-a="modifier">Modifier ou remplacer</button></div><p><b>${r.titre}</b>, ${pluriel(r.articles.length, 'article')}, vérification ${r.mois === 1 ? 'chaque mois' : `tous les ${r.mois} mois`}</p><p class="note">${r.source}</p>${r.valide ? '' : html`<p class="conseil"><b>Point de départ, à faire valider.</b> Aucun référentiel de la PMI du Haut-Rhin écrit pour les crèches n’a été trouvé en ligne. Si vous l’avez, recopiez-le ici : toutes les crèches l’auront.</p>`}</section>`, {
    modifier: () => {
      const f = fenetre('Référentiel de la pharmacie', html`<form data-f="ok"><label for="pt">Titre</label><input id="pt" name="titre" maxlength="120" value="${r.titre}" required><label for="ps">D’où vient-il ? (document, date, page)</label><textarea id="ps" name="source" rows="3" maxlength="600" required>${r.source}</textarea>
        <label for="pa">Contenu, un article par ligne, puis « : » et le minimum</label><textarea id="pa" name="articles" rows="10" required>${r.articles.map((a) => `${a.nom} : ${a.minimum}`).join('\n')}</textarea><label for="pr">À vérifier sur place, une phrase par ligne</label><textarea id="pr" name="regles" rows="6" required>${r.regles.join('\n')}</textarea>
        <label for="pm">Vérification tous les combien de mois ?</label><input id="pm" name="mois" type="number" inputmode="numeric" min="1" max="12" value="${r.mois}" required><label class="radio"><input type="checkbox" name="valide" ${r.valide ? html`checked` : ''}> Validé par un référent santé ou par la PMI</label>
        <p class="note">Les listes déjà créées par les crèches ne changent pas : elles verront ce qui leur manque et pourront l’ajouter.</p><div class="actions"><button class="bouton">Enregistrer</button>${r.maj ? html`<button type="button" class="texte" data-a="origine">Revenir au point de départ</button>` : ''}</div></form>`, {
        ok: async (x) => {
          const articles = lignes(x.articles).map((t) => { const m = /^(.*\S)\s*:\s*(\d{1,3})$/.exec(t); return { nom: m ? m[1] : t, minimum: m ? Number(m[2]) : 1 }; });
          await api('PUT', 'admin/pharmacie', { titre: x.titre, source: x.source, articles, regles: lignes(x.regles), mois: Number(x.mois), valide: x.valide === 'on' }); f.fermer(); await reglagePharmacie(zone); message('Référentiel enregistré pour toutes les crèches.');
        },
        origine: async () => { if (!await confirmer('Revenir au point de départ ?', 'Votre version du référentiel est effacée. Les listes des crèches ne changent pas.', 'Revenir')) return; await api('DELETE', 'admin/pharmacie'); f.fermer(); await reglagePharmacie(zone); },
      });
    },
  });
}
