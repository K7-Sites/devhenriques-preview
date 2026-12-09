import {load} from 'cheerio';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const source = path.resolve(process.argv[2] || path.join(root, '../devHenriques'));
const theme = path.join(source, 'wp-content/themes/k7-institutional/assets');
const origin = 'http://devhenriques.test';
const sha = data => createHash('sha256').update(data).digest('hex');
const git = (...args) => execFileSync('git', ['--no-optional-locks','-C',source,...args]);
const stamp = () => sha(Buffer.concat([git('rev-parse','HEAD'),git('status','--porcelain'),git('diff','HEAD','--binary'),fs.readFileSync(path.join(theme,'dist/.vite/manifest.json'))]));
const before = stamp();
async function fetchLocal(url) {
  if (new URL(url).origin !== origin) throw Error('Origem inesperada');
  const response = await fetch(url,{redirect:'error'});
  if (!response.ok) throw Error(response.status+' '+new URL(url).pathname);
  return Buffer.from(await response.arrayBuffer());
}
const page = await fetchLocal(origin);
// Revise conteúdo, mídias, alterações de autorização e filtros antes de aprovar outra versão.
if (before !== 'b4b9d52345f658618a838e1bf466aa676d42a6406cef91d9d0e0ab7344d0f748' || sha(page) !== '0ae2184dd592a65c334f79903a0ef4d031c0dd1d6aa86386963128709a55219c') throw Error('Nova versão da origem: revise a elegibilidade antes de atualizar as impressões aprovadas.');
const $ = load(page.toString());
const assets = new Map();
const media = JSON.parse(fs.readFileSync(path.join(source,'scripts/media/manifest.json'))).assets;
const approved = new Set(media.filter(m => m.status === 'autorizada').map(m => m.filename));
const brand = ['logo-henriques-marques-header.png','logo-henriques-marques-rodape.png'];
function capture(raw,kind) {
  const url = new URL(raw,origin);
  const name = path.posix.basename(url.pathname);
  if (url.origin !== origin || !/^[\w.-]+$/.test(name)) throw Error('Recurso inesperado');
  if (kind==='images') {
    const original = name.replace(/-\d+x\d+(?=\.)/,'');
    if (!url.pathname.startsWith('/wp-content/uploads/') || !(approved.has(original)||brand.includes(original))) throw Error('Mídia sem autorização: '+name);
  }
  const target = '/assets/'+kind+'/'+name;
  if (assets.has(target) && assets.get(target)!==url.href) throw Error('Colisão: '+name);
  assets.set(target,url.href);
  return target;
}
if ($('#wpadminbar,body.logged-in').length) throw Error('Sessão autenticada');
$('.k7-indicators,.k7-projects,.k7-safety__refs,[data-local-preview]').remove();
$('article').filter((_,e)=>/\bTESTE\b/i.test($(e).text())).remove();
$('form,iframe,script:not(#k7-institutional-js-module),meta[name=generator],link:not([rel=stylesheet]),#wp-emoji-styles-inline-css').remove();
$('meta[name=robots]').attr('content','noindex, nofollow, noarchive');
const dist = '/wp-content/themes/k7-institutional/assets/dist/';
const manifest = JSON.parse(fs.readFileSync(path.join(theme,'dist/.vite/manifest.json')));
const entries = new Map(Object.values(manifest).map(m=>[dist+m.file,m]));
function bundle(entry) {
  const item = manifest[entry];
  const kind = item.file.endsWith('.js')?'js':'css';
  capture(dist+item.file,kind);
  for(const dep of [...item.imports||[],...item.dynamicImports||[]]) bundle(dep);
}
$('link[rel=stylesheet],script[src]').each((_,e)=>{
  const attr=e.name==='link'?'href':'src';
  const url=new URL($(e).attr(attr),origin);
  const item=entries.get(url.pathname);
  if(!item || url.origin!==origin) throw Error('Entrada não revisada: '+url.pathname);
  bundle(item.src);
  $(e).attr(attr,capture(url.href,attr==='src'?'js':'css'));
});
$('img,source').each((_,e)=>{
  if($(e).attr('src')) $(e).attr('src',capture($(e).attr('src'),'images'));
  if($(e).attr('srcset')) $(e).attr('srcset',$(e).attr('srcset').split(',').map(piece=>{
    const [url,width]=piece.trim().split(/\s+/);
    return [capture(url,'images'),width].filter(Boolean).join(' ');
  }).join(', '));
});
$('style.wp-fonts-local').each((_,e)=>{
  $(e).text($(e).text().replace(/url\(['"]?([^)'"]+)['"]?\)/g,(_,url)=>{
    if(new URL(url).pathname!=='/wp-content/themes/k7-institutional/assets/fonts/archivo/archivo-latin.woff2') throw Error('Fonte desconhecida');
    return 'url('+capture(url,'fonts')+')';
  }));
});
$('a[href]').each((_,e)=>{
  const href=$(e).attr('href'), url=new URL(href,origin);
  if(url.origin!==origin) return;
  if(url.pathname==='/' && !url.search && (!url.hash || $('[id]').toArray().some(x=>x.attribs.id===url.hash.slice(1)))) {
    $(e).attr('href',url.hash||'/'); return;
  }
  $(e).attr({'href':'#preview-note','data-preview-unavailable':'','aria-describedby':'preview-note'});
});
$('body').append('<div id="preview-note" role="status" style="display:none;position:fixed;bottom:1rem;left:1rem;z-index:9999;background:#fff;color:#16242b;padding:.75rem 1rem">Página interna disponível na versão definitiva.</div><script src="/assets/notice.js" defer></script>');
const html=$.html().replace(/\/\*# sourceURL=[^*]*\*\//g,'');
const forbidden=/devhenriques\.test|localhost|127\.0\.0\.1|\/wp-admin\b|wp-json|\/wp-content\/|wpnonce|data-local-preview|\[TESTE\]|[a-z]:\\|wp-config\.php/i;
if(forbidden.test(html) || /\bTESTE\b/.test($('body').text())) { const i=html.search(forbidden); throw Error('HTML requer revisão: '+html.slice(Math.max(0,i-90),i+110)); }
const files=new Map();
for(const [target,url] of assets) {
  const bytes=await fetchLocal(url);
  if(/\.(js|css)$/.test(target) && forbidden.test(bytes.toString())) throw Error('Referência local em '+target);
  files.set(target,bytes);
}
files.set('/index.html',html);
files.set('/robots.txt','User-agent: *\nDisallow: /\n');
files.set('/assets/notice.js',"let timer; document.addEventListener('click', event => { if (!event.target.closest('[data-preview-unavailable]')) return; event.preventDefault(); const note = document.getElementById('preview-note'); note.style.display = 'block'; clearTimeout(timer); timer = setTimeout(() => note.style.display = 'none', 3500); });");
if(before!==stamp() || sha(page)!==sha(await fetchLocal(origin))) throw Error('Origem mudou durante a captura');
const next=fs.mkdtempSync(path.join(root,'.export-'));
for(const [name,data] of files) {
  const filename=path.join(next,name);
  fs.mkdirSync(path.dirname(filename),{recursive:true});
  fs.writeFileSync(filename,data);
}
const output=path.join(root,'public'), backup=path.join(root,'.previous-'+Date.now());
if(fs.existsSync(output)) fs.renameSync(output,backup);
try {fs.renameSync(next,output);} catch(err){if(fs.existsSync(backup)) fs.renameSync(backup,output);throw err;}
console.log(JSON.stringify({files:files.size,bytes:[...files.values()].reduce((n,v)=>n+Buffer.byteLength(v),0),sourceFingerprint:before},null,2));

