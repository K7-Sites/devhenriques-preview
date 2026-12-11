// Exporta a Home do WordPress local para as variantes pública (public/) e privada (private-review/).
//
// Uso: node export.mjs [caminho-do-devHenriques] [--private | --all]
//   (sem flag)  variante pública
//   --private   variante privada
//   --all       as duas, a partir da MESMA captura do HTML
//
// Garantias:
// - Reprodutível: a mesma origem (commit do devHenriques sem alterações + build do tema)
//   gera bytes idênticos. Árvore suja na origem interrompe a exportação.
// - Mídia: a pública só leva imagens "autorizada" (manifesto) e o logotipo da empresa; a
//   privada também leva as marcas com presentationPermissions.privateClientReview = permitted.
// - Toda saída passa por verify.mjs antes de substituir a anterior (que vira .previous-*).
import { load } from 'cheerio';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { verifyVariant } from './verify.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const source = path.resolve(args.find(a => !a.startsWith('--')) || path.join(root, '../devHenriques'));
const variants = args.includes('--all') ? ['public', 'private'] : args.includes('--private') ? ['private'] : ['public'];
const theme = path.join(source, 'wp-content/themes/k7-institutional/assets');
const origin = 'http://devhenriques.test';
const sha = data => createHash('sha256').update(data).digest('hex');
const git = (...a) => execFileSync('git', ['--no-optional-locks', '-C', source, ...a]).toString();

// 1. Origem limpa e estável.
if (git('status', '--porcelain').trim()) throw Error('devHenriques com alterações não commitadas: exporte só a partir de um commit.');
const manifestFile = path.join(theme, 'dist/.vite/manifest.json');
const stamp = () => sha(git('rev-parse', 'HEAD') + fs.readFileSync(manifestFile));
const before = stamp();

async function fetchLocal(url) {
	if (new URL(url).origin !== origin) throw Error('Origem inesperada: ' + url);
	const response = await fetch(url, { redirect: 'error' });
	if (!response.ok) throw Error(response.status + ' ' + new URL(url).pathname);
	return Buffer.from(await response.arrayBuffer());
}

const page = await fetchLocal(origin + '/');
const routes = new Map([['/',page]]);
for (const slug of ['projetos-de-engenharia','instalacoes-eletricas','instalacoes-hidraulicas','seguranca-contra-incendio','manutencao-preventiva','construcao-civil']) {
	const route = '/areas-de-atuacao/'+slug+'/';
	const bytes = await fetchLocal(origin+route);
	const doc = load(bytes);
	if(doc('main section').length < 4 || !doc('main h1').length || doc('#wpadminbar, body.logged-in').length) throw Error('Página incompleta: '+route);
	routes.set(route,bytes);
}
if (/id="wpadminbar"|class="[^"]*logged-in/.test(page.toString())) throw Error('Sessão autenticada na captura');

// 2. Regras de mídia a partir do manifesto do devHenriques.
const media = JSON.parse(fs.readFileSync(path.join(source, 'scripts/media/manifest.json'))).assets;
const approved = new Set(media.filter(m => m.status === 'autorizada').map(m => m.filename));
const privatePermitted = new Set(media.filter(m => m.presentationPermissions?.privateClientReview === 'permitted').map(m => m.filename));
const brand = ['logo-henriques-marques-header.png', 'logo-henriques-marques-rodape.png'];
const forbidden = /devhenriques\.test|localhost|127\.0\.0\.1|\/wp-admin\b|wp-json|\/wp-content\/|wpnonce|data-local-preview|\[TESTE\]|[a-z]:\\|wp-config\.php/i;
const dist = '/wp-content/themes/k7-institutional/assets/dist/';
const viteManifest = JSON.parse(fs.readFileSync(manifestFile));
const entries = new Map(Object.values(viteManifest).map(m => [dist + m.file, m]));

const summaries = [
	'Uma prévia dos pontos que podem compor uma revisão das instalações elétricas.',
	'Uma prévia dos assuntos previstos para o artigo sobre segurança contra incêndio.',
	'Uma prévia dos temas ligados à reforma e à ampliação dos centros de medição.',
];
const notice = "let timer; document.addEventListener('click', event => { if (!event.target.closest('[data-preview-unavailable]')) return; event.preventDefault(); const note = document.getElementById('preview-note'); note.style.display = 'block'; clearTimeout(timer); timer = setTimeout(() => note.style.display = 'none', 3500); });";

async function build(variant, route, captured) {
	const isPrivate = variant === 'private';
	const $ = load(captured.toString());
	const assets = new Map();

	function capture(raw, kind) {
		const url = new URL(raw, origin);
		const name = path.posix.basename(url.pathname);
		if (url.origin !== origin || !/^[\w.-]+$/.test(name)) throw Error('Recurso inesperado: ' + raw);
		if (kind === 'images') {
			const original = name.replace(/-\d+x\d+(?=\.)/, '');
			const allowed = approved.has(original) || brand.includes(original) || (isPrivate && privatePermitted.has(original));
			if (!url.pathname.startsWith('/wp-content/uploads/') || !allowed) throw Error(`Mídia sem autorização para a variante ${variant}: ${name}`);
		}
		const target = '/assets/' + kind + '/' + name;
		if (assets.has(target) && assets.get(target) !== url.href) throw Error('Colisão: ' + name);
		assets.set(target, url.href);
		return target;
	}

	// Conteúdo restrito (marcado com data-local-preview no WordPress local).
	if (isPrivate) {
		$('.k7-indicators__item,.k7-projects').removeAttr('data-local-preview');
		$('.k7-indicators__eyebrow,.k7-projects__eyebrow').append(' · Dados provisórios');
		// Marcas autorizadas só para a homologação privada: mantém o markup do WordPress e
		// avisa o cliente de que marcas e vínculos ainda dependem da aprovação dele.
		$('.k7-projects__logo[data-local-preview],.k7-safety__refs [data-local-preview]').removeAttr('data-local-preview');
		$('.k7-projects__eyebrow,.k7-safety__refs-title').append(' · Marcas e vínculos provisórios, sujeitos à aprovação do cliente');
	} else {
		$('.k7-indicators__item[data-local-preview]').each((_, e) => {
			const item = $(e);
			const label = item.find('.k7-stat__label').text();
			item.removeAttr('data-local-preview').empty().append('<p class="k7-stat"><span class="k7-stat__value">—</span><span class="k7-stat__label"></span></p>');
			item.find('.k7-stat__label').text(label + ' · ilustrativo');
		});
		$('.k7-projects[data-local-preview]').removeAttr('data-local-preview');
		$('.k7-projects__title').text('Obras realizadas');
		$('.k7-projects__logo[data-local-preview],.k7-safety__refs [data-local-preview]').each((_, e) => {
			$(e).removeAttr('data-local-preview').empty().append('<span>Marca ilustrativa</span>');
		});
	}
	$('[data-local-preview]').remove();

	// Blog: três cards demonstrativos.
	const cards = $('.k7-blog article');
	if (route==='/' && cards.length !== summaries.length) throw Error('Revise a seleção de artigos demonstrativos.');
	cards.each((i, e) => {
		const card = $(e);
		const title = card.find('.k7-card__title a');
		title.text(isPrivate ? title.text().replace(/^\[TESTE\]\s*/i, '') : 'Conteúdo ilustrativo · ' + card.find('.k7-card__category').text());
		card.find('.k7-card__test').text('Ilustrativo');
		const excerpt = card.find('.k7-card__excerpt');
		excerpt.text(isPrivate ? excerpt.text().replace(/\bTESTE\b/gi, 'demonstração') : summaries[i]);
		card.find('.k7-card__media--empty').empty().append('<span>Imagem ilustrativa a definir</span>');
	});
	$('article').filter((_, e) => /\bTESTE\b/i.test($(e).text())).remove();

	// Limpeza de recursos do WordPress que não fazem sentido no estático.
	$('form,iframe,script:not(#k7-institutional-js-module),meta[name=generator],link:not([rel=stylesheet]),#wp-emoji-styles-inline-css').remove();
	$('meta[name=robots]').attr('content', 'noindex, nofollow, noarchive');

	function bundle(entry) {
		const item = viteManifest[entry];
		capture(dist + item.file, item.file.endsWith('.js') ? 'js' : 'css');
		for (const dep of [...item.imports || [], ...item.dynamicImports || []]) bundle(dep);
	}
	$('link[rel=stylesheet],script[src]').each((_, e) => {
		const attr = e.name === 'link' ? 'href' : 'src';
		const url = new URL($(e).attr(attr), origin);
		const item = entries.get(url.pathname);
		if (!item || url.origin !== origin) throw Error('Entrada não revisada: ' + url.pathname);
		bundle(item.src);
		$(e).attr(attr, capture(url.href, attr === 'src' ? 'js' : 'css'));
	});
	$('img,source').each((_, e) => {
		if ($(e).attr('src')) $(e).attr('src', capture($(e).attr('src'), 'images'));
		if ($(e).attr('srcset')) {
			$(e).attr('srcset', $(e).attr('srcset').split(',').map(piece => {
				const [url, width] = piece.trim().split(/\s+/);
				return [capture(url, 'images'), width].filter(Boolean).join(' ');
			}).join(', '));
		}
	});
	$('style.wp-fonts-local').each((_, e) => {
		$(e).text($(e).text().replace(/url\(['"]?([^)'"]+)['"]?\)/g, (_, url) => {
			if (new URL(url).pathname !== '/wp-content/themes/k7-institutional/assets/fonts/archivo/archivo-latin.woff2') throw Error('Fonte desconhecida');
			return 'url(' + capture(url, 'fonts') + ')';
		}));
	});
	$('a[href]').each((_, e) => {
		const href = $(e).attr('href'), url = new URL(href, origin+route);
		if (url.origin !== origin) return;
		if (href === '#') return; // "Voltar ao topo" (funciona sem JS).
		if(url.pathname==='/areas-de-atuacao/' && !url.search){$(e).attr('href','/#areas-de-atuacao');return;}
		if(!url.search && (url.pathname==='/' || (isPrivate && routes.has(url.pathname)))) {
			if(!url.hash || url.pathname!==route || $('[id]').toArray().some(x=>x.attribs.id===url.hash.slice(1))){
				$(e).attr('href',(url.pathname===route && url.hash?'':url.pathname)+url.hash);return;
			}
		}
		if (url.pathname === '/' && !url.search && (!url.hash || $('[id]').toArray().some(x => x.attribs.id === url.hash.slice(1)))) {
			$(e).attr('href', url.hash || '/');
			return;
		}
		$(e).attr({ href: '#preview-note', 'data-preview-unavailable': '', 'aria-describedby': 'preview-note' });
	});
	$('body').append('<div id="preview-note" role="status" style="display:none;position:fixed;bottom:1rem;left:1rem;z-index:9999;background:#fff;color:#16242b;padding:.75rem 1rem">Página interna disponível na versão definitiva.</div><script src="/assets/notice.js" defer></script>');

	const html = $.html().replace(/\/\*# sourceURL=[^*]*\*\//g, '');
	if (forbidden.test(html) || /\bTESTE\b/.test($('body').text())) {
		const i = html.search(forbidden);
		throw Error('HTML requer revisão: ' + html.slice(Math.max(0, i - 90), i + 110));
	}

	const files = new Map();
	for (const [target, url] of [...assets].sort(([a], [b]) => a.localeCompare(b))) {
		const bytes = await fetchLocal(url);
		if (/\.(js|css)$/.test(target) && forbidden.test(bytes.toString())) throw Error('Referência local em ' + target);
		files.set(target, bytes);
	}
	files.set(route+'index.html', Buffer.from(html));
	files.set('/robots.txt', Buffer.from('User-agent: *\nDisallow: /\n'));
	files.set('/assets/notice.js', Buffer.from(notice));
	if (isPrivate) {
		// Favicon provisório: sem origem no WordPress; fica só na variante privada (private-static/, fora do Git).
		const favicon = path.join(root, 'private-static/favicon.ico');
		if (!fs.existsSync(favicon)) throw Error('private-static/favicon.ico ausente');
		files.set('/favicon.ico', fs.readFileSync(favicon));
	}
	return files;
}

// 3. Monta todas as variantes pedidas a partir da mesma captura.
const built = new Map();
for (const variant of variants) {
	const files=new Map();
	for(const [route,captured] of routes){
		if(variant==='public' && route!=='/') continue; // Conteúdo interno exclusivo da homologação.
		for(const [name,data] of await build(variant,route,captured)) files.set(name,data);
	}
	built.set(variant,files);
}
for(const [route,captured] of routes) if(!captured.equals(await fetchLocal(origin+route))) throw Error('Origem mudou: '+route);
if (before !== stamp() || sha(page) !== sha(await fetchLocal(origin + '/'))) throw Error('Origem mudou durante a captura');

// 4. Escreve em pasta temporária, verifica e só então substitui (a anterior vira .previous-*).
const report = { source: git('rev-parse', '--short', 'HEAD').trim(), fingerprint: before.slice(0, 16), variants: {} };
for (const [variant, files] of built) {
	const next = fs.mkdtempSync(path.join(root, '.export-'));
	for (const [name, data] of files) {
		const filename = path.join(next, name);
		fs.mkdirSync(path.dirname(filename), { recursive: true });
		fs.writeFileSync(filename, data);
	}
	const problems = verifyVariant(next, variant, source);
	if (problems.length) {
		fs.rmSync(next, { recursive: true, force: true });
		throw Error(`Verificação da variante ${variant} falhou:\n- ` + problems.join('\n- '));
	}
	const output = path.join(root, variant === 'private' ? 'private-review' : 'public');
	const digest = sha([...files].map(([n, d]) => n + ':' + sha(d)).join('\n'));
	const previous = fs.existsSync(output) ? fs.readdirSync(output, { recursive: true }).length : 0;
	const unchanged = fs.existsSync(output) && sha(listDigest(output)) === sha(listDigest(next));
	if (unchanged) {
		fs.rmSync(next, { recursive: true, force: true });
	} else {
		const backup = path.join(root, `.previous-${Date.now()}-${variant === 'private' ? 'private-review' : 'public'}`);
		if (fs.existsSync(output)) fs.renameSync(output, backup);
		try { fs.renameSync(next, output); } catch (err) { if (fs.existsSync(backup)) fs.renameSync(backup, output); throw err; }
	}
	report.variants[variant] = { files: files.size, bytes: [...files.values()].reduce((n, v) => n + v.length, 0), digest: digest.slice(0, 16), unchanged, previousEntries: previous };
}
console.log(JSON.stringify(report, null, 2));

function listDigest(dir) {
	return fs.readdirSync(dir, { recursive: true })
		.map(String)
		.filter(f => fs.statSync(path.join(dir, f)).isFile())
		.sort()
		.map(f => f.split(path.sep).join('/') + ':' + sha(fs.readFileSync(path.join(dir, f))))
		.join('\n');
}
