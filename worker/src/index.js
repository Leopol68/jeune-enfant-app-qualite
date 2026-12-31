// Service IA de l'application d'audit EAJE (Cloudflare Worker).
// Rôle : garder la clé API Anthropic côté serveur et rédiger la synthèse
// et les recommandations à partir des notes et commentaires de l'audit.
// Aucune donnée n'est stockée ici.
import Anthropic from '@anthropic-ai/sdk';

const MODEL = 'claude-opus-5-5';
const MAX_BODY = 200_000; // octets : les photos ne sont jamais envoyées

const SYSTEM = `Tu assistes une consultante en qualité d'accueil du jeune enfant qui audite des établissements d'accueil du jeune enfant (EAJE : crèches, micro-crèches) en France.
Elle te transmet les résultats d'un audit : pour chaque critère de la grille, un niveau de 1 à 4 (1 = non mis en œuvre, 2 = partiellement appliqué, 3 = satisfaisant, 4 = très satisfaisant et maîtrisé), « NE » (non observé) ou rien (non renseigné), et ses commentaires de terrain.

Rédige en français, pour le rapport remis au gestionnaire et à l'équipe de la structure :
1. "synthese" : une synthèse générale de 2 à 4 paragraphes. Commence par l'impression d'ensemble, puis les points forts, puis les points de vigilance. Appuie-toi sur les notes et cite les observations de la consultante quand elles éclairent un point.
2. "recommandations" : un plan d'actions de 3 à 7 actions, de la plus prioritaire à la moins prioritaire. Une action par ligne, numérotée (« 1. … »). Chaque action est concrète, réaliste pour une équipe de crèche, et indique entre parenthèses le ou les critères qu'elle vise (ex. « (A2.1) »). Priorise les critères notés 1, puis 2.

Règles :
- N'invente aucun fait qui ne figure pas dans les données. Ce qui n'est pas renseigné ou non observé n'est ni un point fort ni un manque : signale-le seulement s'il pèse sur la lecture d'un axe.
- Ne cite aucun nom de personne, même s'il apparaît dans un commentaire.
- La consultante accompagne l'équipe, elle ne la contrôle pas. N'écris jamais qu'elle vérifie, contrôle, valide ou inspecte, et ne parle ni de conformité ni de manquement : parle d'observations, d'échanges, de pistes et de points à faire ensemble.
- Ton professionnel, factuel et bienveillant, orienté amélioration continue. Pas de jargon inutile, pas de formules creuses.
- Texte brut : pas de Markdown (ni titres, ni gras, ni puces avec astérisques). Paragraphes séparés par une ligne vide.`;

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    synthese: { type: 'string' },
    recommandations: { type: 'string' },
  },
  required: ['synthese', 'recommandations'],
  additionalProperties: false,
};

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/') return json({ ok: true, service: 'audit-eaje-ia' }, 200, cors);
    if (request.method !== 'POST' || url.pathname !== '/synthese') return json({ error: 'Introuvable' }, 404, cors);
    if (!cors['Access-Control-Allow-Origin']) return json({ error: 'Origine non autorisée' }, 403, cors);
    if (!env.ANTHROPIC_API_KEY || !env.ACCESS_CODE) return json({ error: 'Service non configuré' }, 500, cors);
    if (!safeEqual(request.headers.get('X-Access-Code') || '', env.ACCESS_CODE)) return json({ error: "Code d'accès incorrect" }, 401, cors);

    const raw = await request.text();
    if (raw.length > MAX_BODY) return json({ error: 'Audit trop volumineux' }, 413, cors);
    let audit;
    try { audit = validate(JSON.parse(raw)); } catch (e) { return json({ error: 'Données invalides : ' + e.message }, 400, cors); }

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined }); // baseURL : tests uniquement
    try {
      const response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default', // si le modèle refuse, l'API réessaie sur le modèle de repli recommandé
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
        system: SYSTEM,
        messages: [{ role: 'user', content: formatAudit(audit) }],
      });
      if (response.stop_reason === 'refusal') return json({ error: 'La demande a été refusée par le modèle.' }, 502, cors);
      if (response.stop_reason === 'max_tokens') return json({ error: 'Réponse incomplète, réessayez.' }, 502, cors);
      const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      const out = JSON.parse(text);
      return json({ synthese: out.synthese.trim(), recommandations: out.recommandations.trim(), model: response.model }, 200, cors);
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) return json({ error: 'Clé API invalide côté serveur' }, 502, cors);
      if (err instanceof Anthropic.RateLimitError) return json({ error: 'Service saturé, réessayez dans une minute' }, 503, cors);
      if (err instanceof Anthropic.APIError) return json({ error: `Erreur du service IA (${err.status})` }, 502, cors);
      return json({ error: 'Erreur inattendue : ' + err.message }, 500, cors);
    }
  },
};

// ---- Entrée attendue ----
// { echelle: [{valeur, libelle}], axes: [{numero, titre, criteres: [{id, libelle, indicateurs, niveau, commentaire}]}] }
function validate(d) {
  if (!d || !Array.isArray(d.axes) || !d.axes.length) throw new Error('axes manquants');
  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  return {
    axes: d.axes.slice(0, 30).map((a) => ({
      numero: Number(a.numero) || 0,
      titre: str(a.titre, 200),
      criteres: (Array.isArray(a.criteres) ? a.criteres : []).slice(0, 50).map((c) => ({
        id: str(c.id, 20),
        libelle: str(c.libelle, 300),
        indicateurs: str(c.indicateurs, 300),
        niveau: [1, 2, 3, 4, 5].includes(c.niveau) || c.niveau === 'NE' ? c.niveau : null,
        commentaire: str(c.commentaire, 3000),
      })),
    })),
  };
}

function formatAudit(audit) {
  const lines = ["Résultats de l'audit :", ''];
  for (const a of audit.axes) {
    const notes = a.criteres.map((c) => c.niveau).filter((n) => typeof n === 'number');
    const moy = notes.length ? (notes.reduce((x, y) => x + y, 0) / notes.length).toFixed(1) : 'non calculable';
    lines.push(`Axe ${a.numero}. ${a.titre} (moyenne : ${moy} sur 4)`);
    for (const c of a.criteres) {
      const niveau = c.niveau == null ? 'non renseigné' : c.niveau === 'NE' ? 'non observé' : `${c.niveau}/4`;
      lines.push(`- ${c.id} ${c.libelle} [indicateurs : ${c.indicateurs}] : ${niveau}`);
      if (c.commentaire.trim()) lines.push(`  Commentaire : ${c.commentaire.trim().replace(/\s*\n\s*/g, ' / ')}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin');
  const h = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Access-Code',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  const allowed = (env.ALLOWED_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (origin && allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } });
}

function safeEqual(a, b) {
  const enc = new TextEncoder();
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
