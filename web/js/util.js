export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

// Construit un élément DOM. Le texte passe toujours par textContent (pas d'injection HTML).
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'value') el.value = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// Écritures en attente, une par objet modifié : elles sont terminées avant de changer d'écran, pour ne pas perdre la dernière frappe.
const enAttente = new Map();
let minuteur;
export function enregistrerBientot(fn, cle = 'audit') {
  if (fn) enAttente.set(cle, fn); else enAttente.delete(cle);
  clearTimeout(minuteur);
  minuteur = setTimeout(terminerEnregistrement, 250);
}
export async function terminerEnregistrement() {
  clearTimeout(minuteur);
  const fns = [...enAttente.values()];
  enAttente.clear();
  for (const fn of fns) await fn();
}

export const pluriel = (n, mot, mots = mot + 's') => `${n} ${n > 1 ? mots : mot}`;

export const fmtDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
};

export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 2500);
}

// Fenêtre au-dessus de l'écran. Renvoie l'élément ; `fermer()` la retire.
export function fenetre(titre, ...contenu) {
  const d = h('dialog', { class: 'fenetre', 'aria-label': titre, onclick: (e) => { if (e.target === d) d.close(); }, onclose: () => d.remove() },
    h('div', { class: 'fenetre-corps' }, h('div', { class: 'fenetre-tete' }, h('h2', { text: titre }), h('button', { type: 'button', class: 'texte', text: 'Fermer', onclick: () => d.close() })), ...contenu));
  document.body.append(d);
  d.showModal();
  return d;
}

export const slug = (s) => (s || 'audit').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');

function download(filename, blob) {
  const a = h('a', { href: URL.createObjectURL(blob), download: filename });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// Sur iPad (surtout en mode app installée), le partage est plus fiable que le téléchargement :
// il propose « Enregistrer dans Fichiers », AirDrop, Mail… Repli : téléchargement classique.
export async function shareOrDownload(filename, blob) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return 'shared'; }
    catch (err) { if (err.name === 'AbortError') return 'aborted'; }
  }
  download(filename, blob);
  return 'downloaded';
}
