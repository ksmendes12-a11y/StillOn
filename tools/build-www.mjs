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
<script>window.APP_CONFIG = ${JSON.stringify({ standalone: true, name: cfg.name, version: cfg.version, aiEndpoint: cfg.aiEndpoint || null, aiTeste: cfg.aiTeste || null, aiRefeicoes: !!cfg.aiRefeicoes, contato: cfg.contato || '', analyticsKey: cfg.analyticsKey || '' })};</script>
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

// 5. site completo (GitHub Pages): página de apresentação na raiz e o app em /app
{
  const site = path.join(root, 'site');
  fs.rmSync(site, { recursive: true, force: true });
  fs.cpSync(www, path.join(site, 'app'), { recursive: true });
  fs.rmSync(path.join(site, 'app', 'CNAME'), { force: true }); fs.rmSync(path.join(site, 'app', '.nojekyll'), { force: true });
  fs.cpSync(path.join(root, 'assets', 'site'), path.join(site, 'img'), { recursive: true });
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const email = (cfg.contato || '').trim();
  const meses = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const d = new Date(cfg.politicaData || Date.now());
  const vars = {
    '{{CONTATO}}': email ? `<a href="mailto:${esc(email)}">${esc(email)}</a>` : '(o e-mail de contato será publicado aqui em breve)',
    '{{CONTATO_LINK}}': email ? `<a href="mailto:${esc(email)}">${esc(email)}</a>` : '',
    '{{RESPONSAVEL}}': esc(cfg.responsavel || 'StillOn'),
    '{{DATA}}': `${d.getDate()} de ${meses[d.getMonth()]} de ${d.getFullYear()}`,
    '{{ANO}}': String(new Date().getFullYear()),
    '{{ANALYTICS_KEY}}': /^[A-Z]-[A-Z]{2}-\w+$/.test(cfg.analyticsKey || '') ? cfg.analyticsKey : '',
    '{{VERSAO}}': esc(cfg.version || ''),
  };
  for (const f of fs.readdirSync(path.join(root, 'site-src'))) {
    let t = fs.readFileSync(path.join(root, 'site-src', f), 'utf8');
    // trechos <!--IA-->…<!--/IA--> só entram com o servidor de leitura ligado; <!--SEM-IA-->…<!--/SEM-IA--> só sem ele
    t = t.replace(cfg.aiEndpoint ? /<!--SEM-IA-->[\s\S]*?<!--\/SEM-IA-->/g : /<!--IA-->[\s\S]*?<!--\/IA-->/g, '').replace(/<!--\/?(SEM-)?IA-->/g, '').replace(cfg.aiEndpoint && cfg.aiRefeicoes ? /<!--SEM-REF-->[\s\S]*?<!--\/SEM-REF-->/g : /<!--REF-->[\s\S]*?<!--\/REF-->/g, '').replace(/<!--\/?(SEM-)?REF-->/g, '');
    for (const [k, v] of Object.entries(vars)) t = t.split(k).join(v);
    fs.writeFileSync(path.join(site, f), t);
  }
  // quem já tinha o app guardado no endereço antigo (raiz): limpa o service worker antigo
  fs.writeFileSync(path.join(site, 'sw.js'), "self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(x=>caches.delete(x)))).then(()=>self.registration.unregister()).then(()=>self.clients.matchAll()).then(cs=>cs.forEach(c=>c.navigate(c.url))));});\n");
  if (cfg.domain) fs.writeFileSync(path.join(site, 'CNAME'), cfg.domain + '\n');
  fs.writeFileSync(path.join(site, '.nojekyll'), '');
  console.log('site/ gerado: apresentação + app/');
}
console.log(`www/ gerado: ${(out.length / 1024).toFixed(0)} KB · ${cfg.name} ${cfg.version}`);
