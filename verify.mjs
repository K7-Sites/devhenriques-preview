// Verificação de uma variante exportada antes de qualquer commit ou publicação.
//
// Uso: node verify.mjs <pasta> <public|private> [caminho-do-devHenriques]
//   Sai com código 1 e lista os problemas se algo falhar.
//   Exemplos: node verify.mjs public public
//             node verify.mjs ../pasta-de-deploy/public private
import { load } from 'cheerio';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const allowedExt = new Set(['.html', '.css', '.js', '.woff2', '.webp', '.png', '.jpg', '.jpeg', '.svg', '.ico', '.txt']);
const textExt = new Set(['.html', '.css', '.js', '.txt', '.svg']);
const localRefs = /devhenriques\.test|localhost|127\.0\.0\.1|\/wp-admin\b|wp-json|\/wp-content\/|wpnonce|data-local-preview|\[TESTE\]|[a-z]:\\|wp-config\.php/i;
const secrets = /_vercel_share|x-vercel-protection-bypass|VERCEL_(OIDC_TOKEN|TOKEN|ORG_ID|PROJECT_ID)|-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{24,}|DB_PASSWORD|AUTH_KEY|SECURE_AUTH_SALT/;
const brand = ['logo-henriques-marques-header.png', 'logo-henriques-marques-rodape.png'];

function files(dir) {
	return fs.readdirSync(dir, { recursive: true }).map(String)
		.filter(f => fs.statSync(path.join(dir, f)).isFile())
		.map(f => '/' + f.split(path.sep).join('/'))
		.sort();
}

/**
 * @param {string} dir     Pasta da variante (contém index.html).
 * @param {'public'|'private'} variant
 * @param {string} source  Caminho do devHenriques (manifesto de mídia).
 * @returns {string[]} Problemas encontrados (vazio = aprovado).
 */
export function verifyVariant(dir, variant, source = path.join(root, '../devHenriques')) {
	const problems = [];
	const fail = msg => problems.push(msg);
	const isPrivate = variant === 'private';
	if (!['public', 'private'].includes(variant)) return ['Variante desconhecida: ' + variant];
	if (!fs.existsSync(path.join(dir, 'index.html'))) return ['index.html ausente em ' + dir];

	// Regras de mídia.
	const media = JSON.parse(fs.readFileSync(path.join(source, 'scripts/media/manifest.json'))).assets;
	const approved = new Set(media.filter(m => m.status === 'autorizada').map(m => m.filename));
	const privatePermitted = new Set(media.filter(m => m.presentationPermissions?.privateClientReview === 'permitted').map(m => m.filename));
	const imageAllowed = name => {
		const original = name.replace(/-\d+x\d+(?=\.)/, '');
		return approved.has(original) || brand.includes(original) || (isPrivate && privatePermitted.has(original));
	};

	// Arquivos: extensões, nomes sensíveis, conteúdo.
	const list = files(dir);
	for (const f of list) {
		const ext = path.extname(f).toLowerCase();
		const base = path.posix.basename(f);
		if (!allowedExt.has(ext)) fail('Extensão não permitida: ' + f);
		if (/^\.env|^\.vercel|\.sql$|\.zip$|\.log$|\.map$/i.test(base) || f.includes('/.vercel/')) fail('Arquivo sensível: ' + f);
		if (f.startsWith('/assets/images/') && !imageAllowed(base)) fail(`Imagem não autorizada para a variante ${variant}: ${base}`);
		if (textExt.has(ext)) {
			const text = fs.readFileSync(path.join(dir, f), 'utf8');
			if (localRefs.test(text)) fail('Referência local/teste em ' + f + ': ' + text.match(localRefs)[0]);
			if (secrets.test(text)) fail('Possível segredo em ' + f + ': ' + text.match(secrets)[0].slice(0, 12) + '…');
		}
	}

	// HTML.
	const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
	const $ = load(html);
	const refs = new Set();
	for(const pagePath of list.filter(f=>f.endsWith('.html'))){
	const doc=load(fs.readFileSync(path.join(dir,pagePath),'utf8'));
	if(doc('form').length || doc('meta[name=robots]').attr('content')!=='noindex, nofollow, noarchive') fail('Página insegura: '+pagePath);
	doc('[src],[href],[srcset]').each((_, e) => {
		for (const attr of ['src', 'href']) { const v = $(e).attr(attr); if (v && v.startsWith('/') && v !== '/') refs.add(v.split(/[?#]/)[0]); }
		const s = $(e).attr('srcset');
		if (s) for (const piece of s.split(',')) { const u = piece.trim().split(/\s+/)[0]; if (u.startsWith('/')) refs.add(u); }
	});
	}
	for(const r of [...refs]) if(r.endsWith('/')) refs.add(r+'index.html');
	for (const m of html.matchAll(/url\((['"]?)(\/assets\/[^)'"]+)\1\)/g)) refs.add(m[2]);
	for (const css of list.filter(f => f.endsWith('.css'))) {
		for (const m of fs.readFileSync(path.join(dir, css), 'utf8').matchAll(/url\((['"]?)(\/assets\/[^)'"]+)\1\)/g)) refs.add(m[2]);
	}
	for (const js of list.filter(f => f.endsWith('.js'))) {
		for (const m of fs.readFileSync(path.join(dir, js), 'utf8').matchAll(/["'`]\.\/([\w.-]+\.js)["'`]/g)) refs.add('/assets/js/' + m[1]);
	}
	for (const r of refs) if (!list.includes(r) && !(r.endsWith('/') && list.includes(r+'index.html'))) fail('Recurso referenciado e ausente: ' + r);
	const expectedRoot = new Set(['/index.html', '/robots.txt', '/assets/notice.js', '/favicon.ico']);
	for (const f of list) if (!refs.has(f) && !expectedRoot.has(f)) fail('Arquivo órfão (não referenciado): ' + f);

	if ($('meta[name=robots]').attr('content') !== 'noindex, nofollow, noarchive') fail('meta robots diferente de noindex, nofollow, noarchive');
	if (!/Disallow: \//.test(fs.readFileSync(path.join(dir, 'robots.txt'), 'utf8'))) fail('robots.txt sem Disallow: /');
	if (/\bTESTE\b/.test($('body').text())) fail('Texto "TESTE" visível');
	if ($('form').length) fail('Formulário no estático');

	// Componentes preservados nas duas variantes.
	if ($('.k7-blog article').length !== 3) fail('Blog: esperava 3 cards, há ' + $('.k7-blog article').length);
	if ($('.k7-projects__logo, .k7-safety__refs-grid li').length !== 8) fail('Esperava 8 espaços de marcas, há ' + $('.k7-projects__logo, .k7-safety__refs-grid li').length);
	if ($('.k7-floating').length !== 1 || !$('[data-floating-top]').length) fail('Botão "voltar ao topo" ausente');
	const wa = $('.k7-floating__whatsapp');
	if (wa.length !== 1) fail('Botão flutuante do WhatsApp ausente');
	else if (wa.is('a') ? !/^https:\/\/wa\.me\/\d+/.test(wa.attr('href') || '') : wa.attr('href') !== undefined) fail('WhatsApp flutuante: link inválido');
	if ($('a[href*="wa.me"]').length && !$('a.k7-floating__whatsapp').length && !$('a[data-cta-destination=whatsapp]').length) fail('Link de WhatsApp inesperado');
	if (!$('[data-reveal]').length) fail('Animações (data-reveal) ausentes');
	if (!$('#k7-institutional-js-module').length || !$('link#k7-institutional-css-css, link#k7-institutional-css').length) fail('CSS/JS do tema ausentes');

	const logoImgs = $('.k7-projects img, .k7-safety__refs img').length;
	const counters = $('[data-counter]').length;
	if (isPrivate) {
		if (logoImgs !== 8) fail('Privada: esperava 8 logotipos com imagem, há ' + logoImgs);
		if (counters !== 5) fail('Privada: esperava 5 contadores, há ' + counters);
		if (!list.includes('/favicon.ico')) fail('Privada: favicon ausente');
		if ($('.k7-projects__eyebrow, .k7-safety__refs-title').filter((_, e) => /Marcas e vínculos provisórios/.test($(e).text())).length !== 2) fail('Privada: aviso de marcas e vínculos provisórios ausente');
	} else {
		if (logoImgs !== 0) fail('Pública: logotipos restritos presentes (' + logoImgs + ')');
		if (counters !== 0) fail('Pública: contadores com valores demonstrativos presentes (' + counters + ')');
		if (list.includes('/favicon.ico')) fail('Pública: favicon provisório presente');
		if (/Dados provisórios/.test(html)) fail('Pública: "Dados provisórios" presente');
		for (const [name] of privatePermitted.entries()) if (html.includes(name.replace(/\.\w+$/, ''))) fail('Pública: referência a marca restrita ' + name);
	}
	return problems;
}

/**
 * Pastas privadas fora do Git deste repositório (nunca versionadas, nunca rastreadas).
 * @returns {string[]}
 */
export function verifyRepository() {
	const problems = [];
	const tracked = execFileSync('git', ['-C', root, 'ls-files', '--', 'private-review', 'private-static', 'evidence', '.vercel']).toString().trim();
	if (tracked) problems.push('Arquivos privados rastreados pelo Git:\n' + tracked);
	for (const p of ['private-review/', 'private-static/', 'evidence/', '.previous-x/', '.export-x/', '.vercel/', '.env.local']) {
		try { execFileSync('git', ['-C', root, 'check-ignore', '-q', p]); } catch { problems.push('Não ignorado pelo Git: ' + p); }
	}
	const vercelignore = fs.readFileSync(path.join(root, '.vercelignore'), 'utf8');
	for (const p of ['private-review/', 'private-static/', 'evidence/', '.previous-*/', '.export-*/']) {
		if (!vercelignore.split(/\r?\n/).includes(p)) problems.push('Ausente do .vercelignore: ' + p);
	}
	return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const [dir, variant, source] = process.argv.slice(2);
	if (!dir || !variant) { console.error('Uso: node verify.mjs <pasta> <public|private> [devHenriques]'); process.exit(2); }
	const problems = [...verifyVariant(path.resolve(dir), variant, source ? path.resolve(source) : undefined), ...verifyRepository()];
	if (problems.length) { console.error('REPROVADO (' + variant + '):\n- ' + problems.join('\n- ')); process.exit(1); }
	console.log('Aprovado: ' + path.resolve(dir) + ' (' + variant + ')');
}
