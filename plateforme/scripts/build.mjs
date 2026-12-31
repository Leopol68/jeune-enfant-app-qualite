// Assemble ce qui n'est pas dans le dépôt : mascotte 3D (three.js inclus), polices et copie de l'outil d'audit.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ICI = join(dirname(fileURLToPath(import.meta.url)), '..'), PUB = join(ICI, 'public'), GEN = join(PUB, 'gen');
rmSync(GEN, { recursive: true, force: true }); mkdirSync(GEN, { recursive: true });
await build({ entryPoints: [join(ICI, 'mascotte/mascotte.js')], bundle: true, minify: true, format: 'esm', target: 'safari16', outfile: join(GEN, 'mascotte.js'), legalComments: 'inline' });
await build({ stdin: { contents: "import q from 'qrcode-generator'; export default (t) => { const c = q(0, 'M'); c.addData(t); c.make(); return c.createSvgTag({ cellSize: 4, margin: 8, scalable: true }); };", resolveDir: ICI }, bundle: true, minify: true, format: 'esm', target: 'safari16', outfile: join(GEN, 'qr.js'), legalComments: 'inline' });
for (const p of ['baloo-2', 'nunito']) cpSync(join(ICI, `node_modules/@fontsource-variable/${p}/files/${p}-latin-wght-normal.woff2`), join(GEN, `${p}.woff2`));
cpSync(join(ICI, '../web/vendor/pdfmake'), join(GEN, 'pdfmake'), { recursive: true }); // registres en PDF, pour les équipes aussi

// L'outil d'audit (dossier web/) reste une appli à part, pour marcher hors ligne. Il reçoit ici les polices et le lien de retour.
const AUD = join(PUB, 'audits');
rmSync(AUD, { recursive: true, force: true }); cpSync(join(ICI, '../web'), AUD, { recursive: true });
cpSync(join(ICI, 'audits-theme.css'), join(AUD, 'theme.css'));
for (const p of ['baloo-2', 'nunito']) cpSync(join(GEN, `${p}.woff2`), join(AUD, `${p}.woff2`));
const remplacer = (f, a, b) => { const s = readFileSync(join(AUD, f), 'utf8'); if (!s.includes(a)) throw new Error(`${f} : repère introuvable (${a})`); writeFileSync(join(AUD, f), s.replace(a, b)); };
remplacer('index.html', '<link rel="stylesheet" href="styles.css">', '<link rel="stylesheet" href="styles.css">\n  <link rel="stylesheet" href="theme.css">');
remplacer('index.html', '  </header>', '  <a class="espace" href="../#admin">Espace d’Edith</a>\n  </header>');
remplacer('sw.js', "'styles.css',", "'styles.css', 'theme.css', 'baloo-2.woff2', 'nunito.woff2',");
remplacer('sw.js', "const CACHE = 'audit-eaje-", "const CACHE = 'plateforme-audit-");
// Le service worker d'origine efface tous les autres caches : ici il ne doit toucher qu'aux siens.
remplacer('sw.js', 'keys.filter((k) => k !== CACHE)', "keys.filter((k) => k !== CACHE && k.startsWith('plateforme-audit-'))");
console.log('Assemblage terminé.');
