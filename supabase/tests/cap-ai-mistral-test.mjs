// Test de la traduction vers l'API Mistral dans la fonction cap-ai (sans Deno ni réseau : fetch simulé).
// Lancer : node supabase/tests/cap-ai-mistral-test.mjs (Node 22.6+ : lit le TypeScript en retirant les types)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const ici = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
const src = fs.readFileSync(path.join(ici, '../functions/cap-ai/index.ts'), 'utf8');
const fn = src.slice(src.indexOf('// Même demande, traduite pour l\'API Mistral'), src.indexOf('Deno.serve(async (req) =>'));
const tete = `
const env: Record<string, string> = { MISTRAL_API_KEY: 'cle-test' };
(globalThis as any).Deno = { env: { get: (k: string) => env[k] } };
const MODELE = 'mistral-small-latest', MODELE_SECOURS = 'mistral-small-latest';
const appels: any[] = []; let reponses: any[] = [];
(globalThis as any).fetch = async (url: string, init: any) => { appels.push({ url, h: init.headers, corps: JSON.parse(init.body) }); const r = reponses.shift(); return new Response(JSON.stringify(r.b), { status: r.s }); };
`;
const fin = `
const res: string[] = []; const T = (n: string, c: boolean, i?: unknown) => res.push((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' -> ' + JSON.stringify(i)));
reponses = [{ s: 200, b: { model: 'mistral-medium-2611', choices: [{ message: { content: '{"resume":"ok"}' } }] } }];
let r: any = await mistral({ model: 'mistral-medium-latest', max_tokens: 9000, messages: [{ role: 'user', content: 'Programme ?' }] }, true);
let a = appels.at(-1);
T('génération : bonne adresse, modèle Medium, clé en Bearer', a.url === 'https://api.mistral.ai/v1/chat/completions' && a.corps.model === 'mistral-medium-latest' && a.h.authorization === 'Bearer cle-test', a);
T('génération : réponse JSON demandée', a.corps.response_format?.type === 'json_object', a.corps);
T('génération : texte et modèle renvoyés', r.texte === '{"resume":"ok"}' && r.modele === 'mistral-medium-2611', r);
reponses = [{ s: 429, b: {} }, { s: 200, b: { choices: [{ message: { content: [{ type: 'text', text: '{"aliments":[]}' }] } }] } }];
r = await mistral({ model: 'mistral-medium-latest', max_tokens: 900, messages: [{ role: 'user', content: [{ type: 'image', source: { media_type: 'image/jpeg', data: 'aGVsbG8=' } }, { type: 'text', text: 'Analyse' }] }] }, true);
a = appels.at(-1);
T('limite atteinte → modèle de secours Small', a.corps.model === 'mistral-small-latest' && r.texte === '{"aliments":[]}', r);
T('photo envoyée en image_url data:', a.corps.messages[0].content[0].image_url === 'data:image/jpeg;base64,aGVsbG8=' && a.corps.messages[0].content[1].text === 'Analyse', a.corps.messages);
reponses = [{ s: 200, b: { choices: [{ message: { content: 'Garde ton rythme.' } }] } }];
r = await mistral({ max_tokens: 400, system: 'Règles', messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }] }, false);
a = appels.at(-1);
T('coach : consignes en message system, rôles conservés, texte libre', a.corps.messages[0].role === 'system' && a.corps.messages[0].content === 'Règles' && a.corps.messages[2].role === 'assistant' && !a.corps.response_format && r.texte === 'Garde ton rythme.', a.corps);
reponses = [{ s: 429, b: {} }, { s: 429, b: {} }];
r = await mistral({ model: 'mistral-medium-latest', max_tokens: 400, messages: [{ role: 'user', content: 'x' }] }, false);
T('deux limites atteintes → rate_limited', r.erreur === 'rate_limited', r);
reponses = [{ s: 401, b: { message: 'Unauthorized' } }];
r = await mistral({ max_tokens: 400, messages: [{ role: 'user', content: 'x' }] }, false);
T('clé refusée → ia_echec', r.erreur === 'ia_echec', r);
reponses = [{ s: 200, b: { choices: [{ finish_reason: 'length', message: { content: '' } }] } }];
r = await mistral({ max_tokens: 400, messages: [{ role: 'user', content: 'x' }] }, false);
T('réponse vide → ia_echec', r.erreur === 'ia_echec', r);
delete env.MISTRAL_API_KEY; r = await mistral({ max_tokens: 1, messages: [] }, false); T('sans clé → ia_non_configuree', r.erreur === 'ia_non_configuree');
console.log(res.join(String.fromCharCode(10))); console.log(res.filter(x => x.startsWith('ok')).length + ' réussis, ' + res.filter(x => x.startsWith('FAIL')).length + ' échoués');
`;
const f = path.join(os.tmpdir(), 'cap-ai-mistral-' + process.pid + '.mts');
fs.writeFileSync(f, tete + fn + fin);
try { await import(pathToFileURL(f).href); } finally { fs.unlinkSync(f); }
