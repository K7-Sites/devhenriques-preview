// Exporta páginas do WordPress local para as variantes pública (public/) e privada (private-review/).
//
// Uso: node export.mjs [caminho-do-devHenriques] [--public | --private | --all] [--allow-dirty]
//   --all (padrão)  as duas variantes, a partir da MESMA captura do HTML
//   --public        só public/ (versionada no Git; o repositório GitHub é público)
//   --private       só private-review/ (fora do Git; mídias restritas para a revisão do cliente)
//   --allow-dirty   aceita alterações não commitadas no devHenriques (rascunho de conferência):
//                   o relatório marca a origem como não reprodutível. Não versione nem publique
//                   uma exportação assim; refaça a partir de um commit.
//
// Garantias:
// - Reprodutível: a mesma origem (commit do devHenriques sem alterações + build do tema)
//   gera bytes idênticos. Árvore suja interrompe, salvo --allow-dirty.
// - Mídia: a pública só leva imagens "autorizada" (manifesto) e o logotipo da empresa; a
//   privada também leva as marcas com presentationPermissions.privateClientReview = permitted.
// - Conteúdo restrito ([data-local-preview]) sai da pública e fica só na privada, exceto as
//   mídias com autorização expressa para esta prévia (preview-permissions.json, publicPreview).
// - Obras realizadas fica fora das duas (na base local só há registros de TESTE).
// - Toda saída passa por verify.mjs antes de substituir a anterior (que vira .previous-*).
import { load } from 'cheerio';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { verifyVariant, ROUTES, publicPreviewFiles } from './verify.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const source = path.resolve(args.find(a => !a.startsWith('--')) || path.join(root, '../devHenriques'));
const allowDirty = args.includes('--allow-dirty');
const variants = args.includes('--public') ? ['public'] : args.includes('--private') ? ['private'] : ['public', 'private'];
const outputs = { public: 'public', private: 'private-review' };
const theme = path.join(source, 'wp-content/themes/k7-institutional/assets');
const origin = 'http://devhenriques.test';
const previewOrigin = 'https://devhenriques-preview.vercel.app'; // Endereço estável da prévia (metatags de compartilhamento).
const sha = data => createHash('sha256').update(data).digest('hex');
const git = (...a) => execFileSync('git', ['--no-optional-locks', '-C', source, ...a]).toString();

// 1. Origem limpa e estável.
const dirty = git('status', '--porcelain').trim() !== '';
if (dirty && !allowDirty) throw Error('devHenriques com alterações não commitadas: exporte a partir de um commit (ou use --allow-dirty só para conferência local).');
const manifestFile = path.join(theme, 'dist/.vite/manifest.json');
const stamp = () => sha(git('rev-parse', 'HEAD') + (dirty ? git('diff', 'HEAD') : '') + fs.readFileSync(manifestFile));
const before = stamp();

async function fetchLocal(url) {
	if (new URL(url).origin !== origin) throw Error('Origem inesperada: ' + url);
	const response = await fetch(url, { redirect: 'error' });
	if (!response.ok) throw Error(response.status + ' ' + new URL(url).pathname);
	return Buffer.from(await response.arrayBuffer());
}

const routes = new Map();
for (const route of ROUTES) {
	const bytes = await fetchLocal(origin + route);
	const doc = load(bytes);
	if (!doc('main h1').length || doc('#wpadminbar, body.logged-in').length) throw Error('Página incompleta ou com sessão autenticada: ' + route);
	routes.set(route, bytes);
}

// 2. Regras de mídia a partir do manifesto do devHenriques.
const media = JSON.parse(fs.readFileSync(path.join(source, 'scripts/media/manifest.json'))).assets;
const approved = new Set(media.filter(m => m.status === 'autorizada').map(m => m.filename));
const privatePermitted = new Set(media.filter(m => m.presentationPermissions?.privateClientReview === 'permitted').map(m => m.filename));
const publicPreview = publicPreviewFiles();
const brand =['logo-henriques-marques-header.png', 'logo-henriques-marques-rodape.png'];
const forbidden = /devhenriques\.test|localhost|127\.0\.0\.1|\/wp-admin\b|wp-json|\/wp-content\/|wpnonce|data-local-preview|\[TESTE\]|[a-z]:\\|wp-config\.php|obras-realizadas/i;
const dist = '/wp-content/themes/k7-institutional/assets/dist/';
const viteManifest = JSON.parse(fs.readFileSync(manifestFile));
const entries = new Map(Object.values(viteManifest).map(m => [dist + m.file, m]));
const notice = "let timer; const base = 'Página interna disponível na versão definitiva.'; document.addEventListener('click', event => { const trigger = event.target.closest('[data-preview-unavailable]'); if (!trigger) return; event.preventDefault(); const note = document.getElementById('preview-note'); note.textContent = trigger.dataset.previewMessage || base; note.style.display = 'block'; clearTimeout(timer); timer = setTimeout(() => note.style.display = 'none', 3500); }); const pick = new URLSearchParams(location.search).get('servico'); const select = document.getElementById('k7-field-service'); if (pick && select && [...select.options].some(o => o.value === pick)) select.value = pick;";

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
			const allowed = approved.has(original) || brand.includes(original) || publicPreview.has(original) || (isPrivate && privatePermitted.has(original));
			if (!url.pathname.startsWith('/wp-content/uploads/') || !allowed) throw Error(`Mídia sem autorização para a variante ${variant}: ${name} (${route})`);
		}
		const target = '/assets/' + kind + '/' + name;
		if (assets.has(target) && assets.get(target) !== url.href) throw Error('Colisão: ' + name);
		assets.set(target, url.href);
		return target;
	}

	// Conteúdo restrito (marcado com data-local-preview no WordPress local): só na privada,
	// salvo quando todas as imagens do elemento estão em preview-permissions.json (publicPreview).
	const previewAllowed = e => { const imgs = $(e).find('img').toArray(); return imgs.length > 0 && imgs.every(i => publicPreview.has(path.posix.basename(new URL($(i).attr('src'), origin).pathname).replace(/-\d+x\d+(?=\.)/, ''))); };
	$('[data-local-preview]').each((_, e) => { if (isPrivate || previewAllowed(e)) $(e).removeAttr('data-local-preview'); else $(e).remove(); });

	// Obras realizadas: fora da apresentação (itens de menu/rodapé e qualquer outro link).
	$('li').filter((_, e) => $(e).children('a').toArray().some(a => /\/obras-realizadas\//.test($(a).attr('href') || ''))).remove();
	if ($('main .k7-card--project, main [class*="k7-projects-hub"], .k7-project-detail').length) throw Error('Conteúdo de Obras realizadas em ' + route);

	// Formulário de pedido (etapa 10): visível e preenchível na prévia, mas sem envio. Sai o
	// <form> (vira <div>), saem os campos técnicos (ação, nonce, token, assinatura, origem e o
	// campo-armadilha) e o atributo que carrega o script de envio; "Enviar pedido" mostra o aviso.
	$('form[data-lead-form]').each((_, e) => {
		const form = $(e);
		form.find('input[type=hidden], .k7-lead-form__trap, template').remove();
		form.find('[data-lead-submit]').attr({ type: 'button', 'data-preview-unavailable': '', 'data-preview-message': 'Envio disponível na versão definitiva do site.', 'aria-describedby': 'preview-note' }).removeAttr('data-lead-submit').removeAttr('data-sending');
		const div = $('<div></div>').attr({ class: form.attr('class'), 'data-preview-form': '' }).html(form.html());
		form.replaceWith(div);
	});

	// Limpeza de recursos do WordPress que não fazem sentido no estático.
	// Favicon da marca (tema, 2026-12-17): mantido nas duas variantes e copiado para /assets/favicon/.
	$('link[rel=icon],link[rel=apple-touch-icon]').each((_, e) => {
		const url = new URL($(e).attr('href'), origin);
		if (!url.pathname.startsWith('/wp-content/themes/k7-institutional/assets/favicon/')) { $(e).remove(); return; }
		$(e).attr('href', capture(url.href, 'favicon'));
	});
	$('form,iframe,script:not(#k7-institutional-js-module),meta[name=generator],link:not([rel=stylesheet]):not([rel=icon]):not([rel=apple-touch-icon]),#wp-emoji-styles-inline-css').remove();
	$('meta[name=robots]').remove();
	$('head').prepend('<meta name="robots" content="noindex, nofollow, noarchive">');

	const bundled = new Set(); // Importações podem formar ciclos (módulo compartilhado entre entradas).
	function bundle(entry) {
		if (bundled.has(entry)) return;
		bundled.add(entry);
		const item = viteManifest[entry];
		capture(dist + item.file, item.file.endsWith('.js') ? 'js' : 'css');
		for (const css of item.css || []) capture(dist + css, 'css');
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
	// Links diretos para arquivos de imagem (ex.: ampliação de galeria).
	$('a[href*="/wp-content/uploads/"]').each((_, e) => { $(e).attr('href', capture($(e).attr('href'), 'images')); });
	$('style.wp-fonts-local').each((_, e) => {
		$(e).text($(e).text().replace(/url\(['"]?([^)'"]+)['"]?\)/g, (_, url) => {
			if (new URL(url).pathname !== '/wp-content/themes/k7-institutional/assets/fonts/archivo/archivo-latin.woff2') throw Error('Fonte desconhecida');
			return 'url(' + capture(url, 'fonts') + ')';
		}));
	});
	$('a[href]').each((_, e) => {
		const href = $(e).attr('href');
		if (href === '#' || href.startsWith('/assets/')) return; // "Voltar ao topo" e mídia já capturada.
		const url = new URL(href, origin + route);
		if (url.origin !== origin) return; // WhatsApp, telefone, redes sociais.
		if (routes.has(url.pathname)) {
			$(e).attr('href', (url.pathname === route && url.hash && !url.search ? '' : url.pathname) + url.search + url.hash);
			return;
		}
		$(e).attr({ href: '#preview-note', 'data-preview-unavailable': '', 'aria-describedby': 'preview-note' });
	});
	// Prévia de links compartilhados (Open Graph, ADR-105 do devHenriques): os aplicativos exigem
	// endereços absolutos. A imagem é capturada como as demais (mesmas regras de autorização) e
	// apontada para o domínio da prévia; og:url só para páginas exportadas.
	const og = $('meta[property="og:image"]');
	$('meta[property="og:image:secure_url"]').remove();
	if (og.length) {
		const abs = previewOrigin + capture(og.attr('content'), 'images');
		og.attr('content', abs).after(`<meta property="og:image:secure_url" content="${abs}">`);
	}
	$('meta[property="og:url"]').each((_, e) => {
		const u = new URL($(e).attr('content'));
		if (u.origin === origin && routes.has(u.pathname)) $(e).attr('content', previewOrigin + u.pathname); else $(e).remove();
	});

	$('body').append('<div id="preview-note" role="status" style="display:none;position:fixed;bottom:1rem;left:1rem;z-index:9999;background:#fff;color:#16242b;padding:.75rem 1rem">Página interna disponível na versão definitiva.</div><script src="/assets/notice.js" defer></script>');

	const html = $.html().replace(/\/\*# sourceURL=[^*]*\*\//g, '');
	if (forbidden.test(html) || /\bTESTE\b/.test($('body').text())) {
		const i = html.search(forbidden);
		throw Error(`HTML requer revisão (${route}): ` + html.slice(Math.max(0, i - 90), i + 110));
	}

	const files = new Map();
	for (const [target, url] of [...assets].sort(([a], [b]) => a.localeCompare(b))) {
		const bytes = await fetchLocal(url);
		if (/\.(js|css)$/.test(target) && /devhenriques\.test|localhost|127\.0\.0\.1|wp-json|wpnonce/i.test(bytes.toString())) throw Error('Referência local em ' + target);
		files.set(target, bytes);
	}
	files.set(route + 'index.html', Buffer.from(html));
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

// 3. Monta as variantes pedidas a partir da mesma captura.
const built = new Map();
for (const variant of variants) {
	const files = new Map();
	for (const [route, captured] of routes) for (const [name, data] of await build(variant, route, captured)) files.set(name, data);
	built.set(variant, files);
}
// Campos do formulário que mudam a cada visita (removidos da saída) não contam como mudança da origem.
const stable = buf => buf.toString().replace(/(name="(?:_k7_lead_nonce|submission_token|rendered_at|signature)" value=")[^"]*"/g, '$1"');
for (const [route, captured] of routes) if (stable(captured) !== stable(await fetchLocal(origin + route))) throw Error('Origem mudou: ' + route);
if (before !== stamp()) throw Error('Origem mudou durante a captura');

// 4. Escreve em pasta temporária, verifica e só então substitui (a anterior vira .previous-*).
const report = { source: git('rev-parse', '--short', 'HEAD').trim() + (dirty ? ' + alterações não commitadas (NÃO reprodutível; não versionar nem publicar)' : ''), fingerprint: before.slice(0, 16), routes: [...routes.keys()], variants: {} };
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
	const output = path.join(root, outputs[variant]);
	const digest = sha([...files].map(([n, d]) => n + ':' + sha(d)).join('\n'));
	const unchanged = fs.existsSync(output) && sha(listDigest(output)) === sha(listDigest(next));
	if (unchanged) {
		fs.rmSync(next, { recursive: true, force: true });
	} else {
		const backup = path.join(root, `.previous-${Date.now()}-${outputs[variant]}`);
		if (fs.existsSync(output)) fs.renameSync(output, backup);
		try { fs.renameSync(next, output); } catch (err) { if (fs.existsSync(backup)) fs.renameSync(backup, output); throw err; }
	}
	report.variants[variant] = { output: outputs[variant], files: files.size, bytes: [...files.values()].reduce((n, v) => n + v.length, 0), digest: digest.slice(0, 16), unchanged };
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
