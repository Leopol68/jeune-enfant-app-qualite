// Point d'entrée Cloudflare : fichiers de l'appli, cookie de session et protection de l'espace d'administration.
import { lireSession, traiter } from './api.js';
import { lecteur } from './etiquettes.js';

const COOKIE = '__Host-session';
const MAX_CORPS = 8_000_000;
const lireJeton = (req) => (req.headers.get('Cookie') || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) || '';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const jeton = lireJeton(req);
    if (url.pathname.startsWith('/api/')) return api(req, url, env, jeton);
    // Le code de l'espace admin et l'outil d'audit ne sont même pas servis aux autres comptes.
    let chemin;
    try { chemin = decodeURIComponent(url.pathname).replace(/[\\/]+/g, '/'); } catch { return new Response('Adresse invalide', { status: 400 }); }
    if (/^\/(admin|audits)(\/|$)/i.test(chemin)) {
      const moi = await lireSession(env.DB, jeton);
      if (moi?.role !== 'admin') {
        return req.headers.get('Accept')?.includes('text/html') ? Response.redirect(url.origin + '/#admin', 302) : new Response('Accès refusé', { status: 403 });
      }
    }
    return securiser(await env.ASSETS.fetch(req), url);
  },
};

async function api(req, url, env, jeton) {
  let corps;
  if (req.method !== 'GET') {
    // Protection contre les requêtes venues d'un autre site, en plus du cookie SameSite=Strict.
    if (req.headers.get('Origin') !== url.origin) return repondre({ erreur: 'Origine refusée' }, 403);
    if (!req.headers.get('Content-Type')?.startsWith('application/json')) return repondre({ erreur: 'Format refusé' }, 415);
    const brut = await req.text();
    if (brut.length > MAX_CORPS) return repondre({ erreur: 'Fichier trop volumineux' }, 413);
    try { corps = brut ? JSON.parse(brut) : {}; } catch { return repondre({ erreur: 'Requête illisible' }, 400); }
  }
  let r;
  try {
    r = await traiter({ methode: req.method, chemin: url.pathname, corps, jeton, ip: req.headers.get('CF-Connecting-IP') || '' }, { DB: env.DB, CLE_INSTALLATION: env.CLE_INSTALLATION, lireEtiquettes: lecteur(env) });
  } catch { return repondre({ erreur: 'Requête illisible' }, 400); }
  const rep = repondre(r.corps, r.statut);
  if (r.jeton != null) rep.headers.append('Set-Cookie', `${COOKIE}=${r.jeton}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${r.jeton ? Math.floor(r.duree / 1000) : 0}`);
  return rep;
}

const repondre = (corps, status) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

function securiser(rep, url) {
  const r = new Response(rep.body, rep);
  const h = r.headers;
  // L'outil d'audit appelle le service IA, dont l'adresse se règle dans ses paramètres.
  const reseau = url.pathname.startsWith('/audits') ? "'self' blob: data: https:" : "'self'";
  h.set('Content-Security-Policy', `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; connect-src ${reseau}; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'`);
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'no-referrer');
  h.set('Permissions-Policy', 'microphone=(), geolocation=()');
  h.set('Strict-Transport-Security', 'max-age=31536000');
  if (/^\/(admin|audits)/.test(url.pathname)) h.set('Cache-Control', 'private, no-cache');
  return r;
}
