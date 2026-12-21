// Gera a pasta www/ (o app que vai dentro do Android) a partir de src/app.html.
// src/app.html é o mesmo código do app no Claude; aqui ele roda sozinho, com os dados no celular.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'app.config.json'), 'utf8'));
let html = fs.readFileSync(path.join(root, 'src/app.html'), 'utf8');

// 1. tira a "moldura" que o Claude coloca em volta da página publicada
html = html.replace(/^<!doctype html><html><head>[\s\S]*?<\/head><body>\s*/i, '');
html = html.replace(/<\/body><\/html>\s*$/i, '');
html = html.replace(/<title>[^<]*<\/title>\s*/i, '');
html = html.replace(/<meta name="claude:[^>]*>\s*/gi, '');

// 2. fontes dentro do app (funciona sem internet)
html = html.replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]*>\s*/i, '');
const fonts = [['Archivo', 'archivo', [400, 500, 600]], ['Archivo Narrow', 'archivo-narrow', [500, 600, 700]]];
const fontCss = fonts.flatMap(([fam, pkg, ws]) => ws.map(w => `@font-face{font-family:'${fam}';font-style:normal;font-weight:${w};font-display:swap;src:url(fonts/${pkg}-latin-${w}-normal.woff2) format('woff2')}`)).join('\n');

// 3. cabeçalho próprio do app
const head = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="${cfg.themeColor}">
<title>${cfg.name}</title>
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icons/icon-192.png">
<link rel="apple-touch-icon" href="icons/icon-180.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="${cfg.shortName}">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="description" content="Treino de academia que ajusta as cargas sozinho, com dieta e avaliação física.">
<style>${fontCss}</style>
<style>:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}
/* no site e no app não existe a barra do Claude por cima: tira a folga extra do topo */
@media (max-width: 600px){html #app{padding-top:16px}}</style>
<script>window.APP_CONFIG = ${JSON.stringify({ standalone: true, name: cfg.name, version: cfg.version, aiEndpoint: cfg.aiEndpoint || null, contato: cfg.contato || '', analyticsKey: cfg.analyticsKey || '' })};</script>
</head>
<body>
`;
// 4. no site (não no Android): funciona sem internet depois da primeira visita
const swReg = `<script>if ('serviceWorker' in navigator && location.protocol === 'https:' && !(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())) { window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {})); }</script>`;
const out = head + html + '\n' + swReg + '\n</body>\n</html>\n';

const www = path.join(root, 'www');
fs.mkdirSync(path.join(www, 'icons'), { recursive: true });
fs.writeFileSync(path.join(www, 'index.html'), out);
fs.writeFileSync(path.join(www, 'manifest.webmanifest'), JSON.stringify({
  name: cfg.name, short_name: cfg.shortName, lang: 'pt-BR', start_url: './', display: 'standalone',
  background_color: cfg.backgroundColor, theme_color: cfg.themeColor,
  icons: [192, 512].map(s => ({ src: `icons/icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png', purpose: 'any maskable' }))
}, null, 2));
fs.mkdirSync(path.join(www, 'fonts'), { recursive: true });
for (const [, pkg, ws] of fonts) for (const w of ws) fs.copyFileSync(path.join(root, `node_modules/@fontsource/${pkg}/files/${pkg}-latin-${w}-normal.woff2`), path.join(www, 'fonts', `${pkg}-latin-${w}-normal.woff2`));
for (const f of fs.readdirSync(path.join(root, 'assets'))) if (/^icon-\d+\.png$/.test(f)) fs.copyFileSync(path.join(root, 'assets', f), path.join(www, 'icons', f));
// ícone do iPhone (180 px), a partir do de 192
{ const src = path.join(root, 'assets', 'icon-180.png'); if (fs.existsSync(src)) fs.copyFileSync(src, path.join(www, 'icons', 'icon-180.png')); }
// service worker: guarda o app no aparelho; a versão muda a cada build para buscar a atualização
const files = ['./', 'index.html', 'manifest.webmanifest', ...fs.readdirSync(path.join(www, 'icons')).map(f => 'icons/' + f), ...fs.readdirSync(path.join(www, 'fonts')).map(f => 'fonts/' + f)];
const ver = cfg.version + '-' + Date.now().toString(36);
fs.writeFileSync(path.join(www, 'sw.js'), `const V = 'stillon-${ver}';
const FILES = ${JSON.stringify(files)};
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') { e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(V).then(c => c.put('index.html', cp)); return r; }).catch(() => caches.match('index.html'))); return; }
  e.respondWith(caches.match(req).then(m => m || fetch(req)));
});
`);
// domínio próprio no GitHub Pages (só preencha "domain" depois de configurar o DNS)
if (cfg.domain) fs.writeFileSync(path.join(www, 'CNAME'), cfg.domain + '\n'); else if (fs.existsSync(path.join(www, 'CNAME'))) fs.unlinkSync(path.join(www, 'CNAME'));
fs.writeFileSync(path.join(www, '.nojekyll'), '');
console.log(`www/ gerado: ${(out.length / 1024).toFixed(0)} KB · ${cfg.name} ${cfg.version}`);
