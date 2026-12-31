import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lecteur } from '../src/etiquettes.js';

const reponse = (stop_reason, texte) => ({ id: 'msg_1', type: 'message', role: 'assistant', model: 'x', stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: texte == null ? [] : [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: texte }] });
const simuler = async (statut, corps, f) => {
  const vrai = globalThis.fetch; let recu;
  globalThis.fetch = async (_, o) => { recu = { corps: JSON.parse(o.body), entetes: new Headers(o.headers) }; return new Response(JSON.stringify(corps), { status: statut, headers: { 'content-type': 'application/json', 'x-should-retry': 'false' } }); };
  try { return [await f(), recu]; } finally { globalThis.fetch = vrai; }
};
const lire = () => lecteur({ ANTHROPIC_API_KEY: 'cle' })(['AAAA']);

test('sans clé, la lecture photo est simplement absente', () => assert.equal(lecteur({}), null));
test('la réponse est relue et nettoyée', async () => {
  const p = { produit: 'Lait', marque: '', fournisseur: '', lot: 'L1', type_date: 'DLC', limite: '2026-02-31', quantite: 0, a_verifier: [] };
  const [r, envoi] = await simuler(200, reponse('end_turn', JSON.stringify({ produits: [p] })), lire);
  assert.deepEqual([r[0].limite, r[0].quantite, r[0].lot], ['', 1, 'L1']);
  assert.equal(envoi.corps.messages[0].content[0].source.data, 'AAAA');
  assert.match(envoi.entetes.get('anthropic-beta'), /server-side-fallback/);
});
test('refus, coupure ou panne : un message clair, jamais de donnée inventée', async () => {
  for (const [s, c] of [[200, reponse('refusal')], [200, reponse('max_tokens', '{"produits":[')], [200, reponse('schema_enforcement_failed', '{}')], [401, { type: 'error', error: { type: 'authentication_error', message: 'x' } }]])
    await assert.rejects(simuler(s, c, lire), (e) => e.statut === 502 && /à la main/.test(e.message));
});
