// Test du Worker avec une fausse API Anthropic locale. Usage : node test/worker.test.mjs
import http from 'node:http';
import worker from '../src/index.js';

let lastBody;
const mock = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    lastBody = { path: req.url, headers: req.headers, json: JSON.parse(b) };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify({ synthese: ' Synthèse test. ', recommandations: '1. Action (A2.1)' }) }],
      usage: { input_tokens: 10, output_tokens: 10 } }));
  });
}).listen(0);
await new Promise((r) => mock.on('listening', r));
const env = { ANTHROPIC_API_KEY: 'sk-test', ACCESS_CODE: 'secret-123', ALLOWED_ORIGIN: 'https://leopol68.github.io', ANTHROPIC_BASE_URL: `http://127.0.0.1:${mock.address().port}` };
const O = 'https://leopol68.github.io';
const payload = { axes: [{ numero: 1, titre: 'Accueil', criteres: [{ id: 'A1.1', libelle: 'Accueil chaleureux', indicateurs: 'prénom', niveau: 2, commentaire: 'Marie appelle les enfants' }] }] };
const call = (headers, body = payload, path = '/synthese', method = 'POST') => worker.fetch(new Request('https://w.example' + path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: method === 'POST' ? JSON.stringify(body) : undefined }), env);
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };

let r = await call({ Origin: 'https://evil.example', 'X-Access-Code': 'secret-123' }); ok(r.status === 403, 'origine refusée');
r = await call({ Origin: O, 'X-Access-Code': 'mauvais' }); ok(r.status === 401, 'mauvais code refusé');
r = await call({ Origin: O, 'X-Access-Code': 'secret-123' }, { axes: [] }); ok(r.status === 400, 'données invalides refusées');
r = await worker.fetch(new Request('https://w.example/synthese', { method: 'OPTIONS', headers: { Origin: O } }), env); ok(r.status === 204 && r.headers.get('access-control-allow-origin') === O, 'préflight CORS');
r = await call({ Origin: O, 'X-Access-Code': 'secret-123' });
const j = await r.json();
ok(r.status === 200 && j.synthese === 'Synthèse test.' && j.recommandations.startsWith('1.'), 'réponse IA relayée ' + r.status + ' ' + JSON.stringify(j));
ok(lastBody.json.model === 'claude-opus-5-5' && lastBody.json.fallbacks === 'default' && lastBody.json.output_config.format.type === 'json_schema', 'requête Anthropic conforme');
ok(String(lastBody.headers['anthropic-beta']).includes('server-side-fallback-2026-07-01'), 'en-tête beta fallback');
ok(lastBody.json.messages[0].content.includes('A1.1 Accueil chaleureux') && lastBody.json.messages[0].content.includes('2/4'), 'audit formaté dans le prompt');
mock.close();
