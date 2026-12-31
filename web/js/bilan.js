// Bilan : résultats, priorités, textes du rapport et PDF, sur un seul écran.
import { db, loadSettings } from './db.js';
import { enregistrerBientot, h, pluriel, shareOrDownload, terminerEnregistrement, toast } from './util.js';
import { avancement, fmtNote, moyenne, niveau, palier, parAxe, pointsForts, priorites } from './notes.js';
import { premierMomentAFaire } from './visite.js';
import { buildReport } from './report.js';
import { envoyerAuPlan, espace } from './plan.js';

const FICHE = [['gestionnaire', 'Gestionnaire'], ['adresse', 'Adresse'], ['places', 'Places agréées', 'number'], ['salaries', 'Nombre de salarié·e·s', 'number']];

export function ecranBilan(audit, structure, { sauver, retourListe }) {
  const { fait, total } = avancement(audit), forts = pointsForts(audit), aTravailler = priorites(audit);
  const pastille = (n, grande) => h('span', { class: `note p-${palier(n)}${grande ? ' grande' : ''}` }, h('b', { text: fmtNote(n) }), ' /4');
  const lien = (c) => h('a', { class: 'ligne', href: `#/audit/${audit.id}/${c.moment}/${c.id}` }, h('b', { class: `rond gros p-${niveau(audit, c)}`, text: String(niveau(audit, c)) }),
    h('span', {}, c.libelle, audit.reponses[c.id].commentaire ? h('small', { text: audit.reponses[c.id].commentaire }) : null));

  const champ = (objet, cle, label, props = {}) => h('label', {}, label, h(props.rows ? 'textarea' : 'input', { value: objet[cle] ?? '', oninput: (e) => { objet[cle] = e.target.value; enregistrerBientot(sauver); }, ...props }));
  const synthese = champ(audit, 'synthese', 'Synthèse', { rows: 6, placeholder: 'Impression d’ensemble, éléments marquants de la visite' });
  const actions = champ(audit, 'actions', 'Recommandations', { rows: 6, placeholder: 'Vos conseils à la crèche, un par ligne' });

  const etatIa = h('p', { class: 'doux', role: 'status' });
  const ia = h('button', { type: 'button', text: 'Proposer un texte avec l’IA', onclick: async () => {
    const st = await loadSettings();
    if (!st.iaUrl || !st.iaCode) { etatIa.textContent = 'Renseignez d’abord l’adresse et le code du service IA dans les réglages, depuis la liste des audits.'; return; }
    if (!navigator.onLine) { etatIa.textContent = 'La rédaction par l’IA demande une connexion Internet.'; return; }
    if ((audit.synthese || audit.actions) && !confirm('Remplacer la synthèse et les recommandations actuelles par une proposition de l’IA ?')) return;
    ia.disabled = true;
    etatIa.textContent = 'Rédaction en cours, jusqu’à une minute…';
    try {
      const r = await demanderIa(audit, structure, st);
      audit.synthese = r.synthese; audit.actions = r.recommandations;
      synthese.querySelector('textarea').value = r.synthese; actions.querySelector('textarea').value = r.recommandations;
      await sauver();
      etatIa.textContent = 'Proposition insérée. Relisez et corrigez avant de créer le rapport.';
    } catch (err) {
      etatIa.textContent = 'Échec : ' + err.message;
    } finally { ia.disabled = false; }
  } });

  const pdf = h('button', { type: 'button', class: 'primaire grand', text: 'Créer le rapport PDF', onclick: async () => {
    pdf.disabled = true; pdf.textContent = 'Création en cours…';
    try {
      await terminerEnregistrement();
      const { blob, filename } = await buildReport(audit.id);
      if (await shareOrDownload(filename, blob) === 'downloaded') toast('Rapport créé');
    } catch (err) {
      console.error(err);
      alert('Le rapport n’a pas pu être créé : ' + err.message);
    } finally { pdf.disabled = false; pdf.textContent = 'Créer le rapport PDF'; }
  } });

  return h('div', { class: 'bilan' },
    fait < total ? h('a', { class: 'alerte', href: `#/audit/${audit.id}/${premierMomentAFaire(audit, structure.moments).id}` }, `${pluriel(total - fait, 'critère')} sans note. `, h('b', { text: 'Compléter la visite' })) : null,
    h('section', { class: 'carte resultats' }, h('div', { class: 'tete' }, h('h2', { text: 'Résultats' }), pastille(moyenne(audit), true)),
      parAxe(audit, structure.axes).map(({ axe, moyenne: m }) => h('div', { class: 'axe' }, h('span', { text: axe.titre }), h('div', { class: 'jauge' }, h('i', { class: `p-${palier(m)}`, style: `width:${m == null ? 0 : 25 * m}%` })), pastille(m)))),
    h('div', { class: 'deux' },
      h('section', { class: 'carte', id: 'priorites' }, h('h2', { text: 'À travailler' }), aTravailler.length ? aTravailler.map(lien) : h('p', { class: 'doux', text: 'Les critères notés 1 ou 2 s’affichent ici.' })),
      h('section', { class: 'carte', id: 'forts' }, h('h2', { text: 'Points forts' }), forts.length ? forts.map(lien) : h('p', { class: 'doux', text: 'Les critères notés 4 s’affichent ici.' }))),
    espace() ? h('section', { class: 'carte suite-audit' }, h('div', {}, h('h2', { text: 'Et après la visite ?' }), h('p', { class: 'doux', text: aTravailler.length
      ? `${pluriel(aTravailler.length, 'point à travailler', 'points à travailler')} à transformer en actions : qui, pour quand, avec quelle formation. Vous en ferez le point ensemble à la prochaine visite.` : 'Envoyez les résultats dans l’espace de la crèche, pour son projet d’évaluation.' })),
      h('button', { type: 'button', text: aTravailler.length ? 'Créer les actions à suivre' : 'Envoyer les résultats', disabled: !fait, onclick: async () => {
        if (fait < total && !confirm(`${pluriel(total - fait, 'critère')} sans note. Envoyer quand même ?`)) return;
        await terminerEnregistrement(); envoyerAuPlan(audit, structure);
      } })) : null,
    h('section', { class: 'carte champs' }, h('h2', { text: 'Textes du rapport' }), synthese, actions,
      h('div', { class: 'actions' }, ia), h('p', { class: 'doux', text: 'L’IA reçoit les notes et les commentaires, jamais le nom de la crèche, son adresse ni les photos.' }), etatIa),
    h('section', { class: 'carte champs' }, h('h2', { text: 'Couverture du rapport' }), h('div', { class: 'deux' },
      champ(audit, 'date', 'Date de la visite', { type: 'date', oninput: (e) => { if (e.target.value) { audit.date = e.target.value; enregistrerBientot(sauver); } } }),
      FICHE.map(([cle, label, type]) => champ(audit.fiche, cle, label, type ? { type, inputmode: 'numeric', min: '0' } : { type: 'text' })))),
    pdf,
    h('button', { type: 'button', class: 'texte danger', text: 'Supprimer cet audit', onclick: async () => {
      if (!confirm(`Supprimer définitivement l’audit « ${audit.creche} » et ses photos ?`)) return;
      await terminerEnregistrement();
      await db.deleteAudit(audit.id);
      toast('Audit supprimé');
      location.hash = retourListe;
    } }));
}

// Envoie au service IA les notes et commentaires seulement : ni nom, ni adresse, ni photos.
async function demanderIa(audit, structure, st) {
  // Le service lit 50 critères par axe au plus : un axe plus long part en plusieurs morceaux.
  const axes = parAxe(audit, structure.axes).flatMap(({ axe, criteres }) => {
    const l = criteres.map((c) => ({ id: `n° ${c.id}`, libelle: c.libelle, indicateurs: c.repere, niveau: niveau(audit, c), commentaire: audit.reponses[c.id]?.commentaire || '' }));
    return Array.from({ length: Math.ceil(l.length / 50) }, (_, i) => ({ numero: axe.numero, titre: i ? `${axe.titre} (suite)` : axe.titre, criteres: l.slice(50 * i, 50 * i + 50) }));
  });
  let res;
  try {
    res = await fetch(st.iaUrl.replace(/\/+$/, '') + '/synthese', { method: 'POST', signal: AbortSignal.timeout(150000),
      headers: { 'Content-Type': 'application/json', 'X-Access-Code': st.iaCode }, body: JSON.stringify({ axes }) });
  } catch (err) {
    throw new Error(err.name === 'TimeoutError' ? 'délai dépassé' : 'service IA injoignable');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `erreur ${res.status}`);
  return data;
}
