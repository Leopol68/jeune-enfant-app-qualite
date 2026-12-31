// Mots de passe, codes personnels et jetons. Rien n'est stocké en clair, sauf la clé des codes temporaires, que le serveur doit relire.
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const deb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const ITERATIONS = 100_000; // maximum accepté par Cloudflare Workers
// Sans 0/O, 1/I/L ni U : un code se recopie sans erreur.
const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';

export const aleatoire = (n = 32) => b64(crypto.getRandomValues(new Uint8Array(n))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

export async function empreinte(texte) {
  return b64(await crypto.subtle.digest('SHA-256', enc.encode(texte)));
}

// 12 caractères tirés au hasard : environ 59 bits, hors de portée d'essais en ligne.
export function nouveauCode() {
  let s = '';
  while (s.length < 12) {
    for (const o of crypto.getRandomValues(new Uint8Array(24))) {
      if (o < ALPHABET.length * 8 && s.length < 12) s += ALPHABET[o % ALPHABET.length];
    }
  }
  return s.match(/.{4}/g).join('-');
}
export const normaliserCode = (c) => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

async function deriver(motDePasse, sel) {
  const cle = await crypto.subtle.importKey('raw', enc.encode(motDePasse), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sel, iterations: ITERATIONS }, cle, 256));
}
export async function hacherMotDePasse(mdp) {
  const sel = crypto.getRandomValues(new Uint8Array(16));
  return `${b64(sel)}:${b64(await deriver(mdp, sel))}`;
}
const FACTICE = `${b64(new Uint8Array(16))}:${b64(new Uint8Array(32))}`;
// Toujours le même travail, même si le compte n'existe pas : la durée ne révèle rien.
export async function verifierMotDePasse(mdp, secret) {
  const [sel, attendu] = (secret || FACTICE).split(':').map(deb64);
  const obtenu = await deriver(mdp, sel);
  return egaux(obtenu, attendu) && Boolean(secret);
}
function egaux(a, b) {
  let d = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ (b[i] ?? 0);
  return d === 0;
}
export const memeTexte = (a, b) => egaux(enc.encode(String(a)), enc.encode(String(b)));

// ---------- Codes temporaires (TOTP, RFC 6238) : ceux des applications Mots de passe, Google Authenticator, etc. ----------
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const nouvelleCle = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (o) => BASE32[o % 32]).join('');
export const pasActuel = () => Math.floor(Date.now() / 30_000);
export async function codeTemporaire(cle, pas = pasActuel()) {
  const bits = Array.from(cle, (c) => BASE32.indexOf(c).toString(2).padStart(5, '0')).join('');
  const octets = Uint8Array.from(bits.match(/.{8}/g), (b) => parseInt(b, 2)), compteur = new DataView(new ArrayBuffer(8)); compteur.setBigUint64(0, BigInt(pas));
  const k = await crypto.subtle.importKey('raw', octets, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const h = new DataView(await crypto.subtle.sign('HMAC', k, compteur.buffer));
  return String((h.getUint32(h.getUint8(19) & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
/** Rend le pas de temps du code s'il est valable (à 30 secondes près) et jamais utilisé, sinon 0. */
export async function verifierTemporaire(cle, code, dernier) {
  let bon = 0;
  for (const pas of [-1, 0, 1].map((n) => pasActuel() + n)) if (memeTexte(await codeTemporaire(cle, pas), code) && pas > dernier) bon = pas;
  return bon;
}
