// Verificação de uma variante exportada antes de qualquer commit ou publicação.
//
// Uso: node verify.mjs <pasta> <public|private> [caminho-do-devHenriques]
//   Sai com código 1 e lista os problemas se algo falhar.
//   Exemplos: node verify.mjs public public
//             node verify.mjs private-review private
import { load } from 'cheerio';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

/** Páginas da apresentação (Obras realizadas fica fora: só há registros de TESTE na base local). */
// Manutenção preventiva e Construção civil saíram do site em 2026-12-16 (páginas em rascunho no WordPress).
export const SERVICES = ['projetos-de-engenharia', 'instalacoes-eletricas', 'instalacoes-hidraulicas', 'seguranca-contra-incendio'];
export const ARTICLES = ['a-importancia-da-manutencao-preventiva-na-eletrica-dos-condominios', 'como-instalar-carregadores-para-carros-eletricos-no-seu-condominio', 'centro-de-medicao-quando-reformar', 'avcb-em-sao-paulo-como-renovar'];
export const ROUTES = ['/', '/areas-de-atuacao/', ...SERVICES.map(s => `/areas-de-atuacao/${s}/`), '/contato/', '/blog/', '/politica-de-privacidade/', ...ARTICLES.map(a => `/${a}/`)];

const allowedExt = new Set(['.html', '.css', '.js', '.woff2', '.webp', '.png', '.jpg', '.jpeg', '.svg', '.ico', '.txt']);
const textExt = new Set(['.html', '.css', '.js', '.txt', '.svg']);
const localRefs = /devhenriques\.test|localhost|127\.0\.0\.1|\/wp-admin\b|wp-json|\/wp-content\/|wpnonce|data-local-preview|\[TESTE\]|[a-z]:\\|wp-config\.php|obras-realizadas/i;
const secrets = /_vercel_share|x-vercel-protection-bypass|VERCEL_(OIDC_TOKEN|TOKEN|ORG_ID|PROJECT_ID)|-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{24,}|DB_PASSWORD|AUTH_KEY|SECURE_AUTH_SALT/;
const brand = ['logo-henriques-marques-header.png', 'logo-henriques-marques-rodape.png'];

/** Arquivos com autorização expressa para a prévia pública (preview-permissions.json). */
export function publicPreviewFiles() {
	const file = path.join(root, 'preview-permissions.json');
	if (!fs.existsSync(file)) return new Set();
	return new Set(JSON.parse(fs.readFileSync(file, 'utf8')).publicPreview.flatMap(p => p.files));
}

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

	// Regras de mídia.
	const media = JSON.parse(fs.readFileSync(path.join(source, 'scripts/media/manifest.json'))).assets;
	const approved = new Set(media.filter(m => m.status === 'autorizada').map(m => m.filename));
	const privatePermitted = new Set(media.filter(m => m.presentationPermissions?.privateClientReview === 'permitted').map(m => m.filename));
	const publicPreview = publicPreviewFiles();
	const restricted = [...privatePermitted].filter(n => !approved.has(n) && !publicPreview.has(n));
	const imageAllowed = name => {
		const original = name.replace(/-\d+x\d+(?=\.)/, '');
		return approved.has(original) || brand.includes(original) || publicPreview.has(original) || (isPrivate && privatePermitted.has(original));
	};

	// Arquivos: páginas esperadas, extensões, nomes sensíveis, conteúdo.
	const list = files(dir);
	for (const route of ROUTES) if (!list.includes(route + 'index.html')) fail('Página ausente: ' + route);
	for (const f of list) {
		const ext = path.extname(f).toLowerCase();
		const base = path.posix.basename(f);
		if (!allowedExt.has(ext)) fail('Extensão não permitida: ' + f);
		if (/^\.env|^\.vercel|\.sql$|\.zip$|\.log$|\.map$/i.test(base) || f.includes('/.vercel/')) fail('Arquivo sensível: ' + f);
		if (f.endsWith('.html') && !ROUTES.includes(f.replace(/index\.html$/, ''))) fail('Página fora da lista: ' + f);
		if (f.startsWith('/assets/images/') && !imageAllowed(base)) fail(`Imagem não autorizada para a variante ${variant}: ${base}`);
		if (textExt.has(ext)) {
			const text = fs.readFileSync(path.join(dir, f), 'utf8');
			if (localRefs.test(text)) fail('Referência local/teste em ' + f + ': ' + text.match(localRefs)[0]);
			if (secrets.test(text)) fail('Possível segredo em ' + f + ': ' + text.match(secrets)[0].slice(0, 12) + '…');
			if (!isPrivate) for (const name of restricted) if (text.includes(name.replace(/\.\w+$/, ''))) fail('Pública: referência a mídia restrita ' + name + ' em ' + f);
		}
	}

	// HTML de cada página.
	const refs = new Set();
	for (const pagePath of list.filter(f => f.endsWith('.html'))) {
		const $ = load(fs.readFileSync(path.join(dir, pagePath), 'utf8'));
		const where = ' (' + pagePath + ')';
		if ($('meta[name=robots]').attr('content') !== 'noindex, nofollow, noarchive') fail('meta robots diferente de noindex, nofollow, noarchive' + where);
		if ($('form').length) fail('Formulário no estático' + where);
		if (/\bTESTE\b/.test($('body').text())) fail('Texto "TESTE" visível' + where);
		if ($('main h1').length !== 1) fail('Esperava um H1' + where);
		if (!$('#k7-institutional-js-module').length || !$('link#k7-institutional-css-css, link#k7-institutional-css').length) fail('CSS/JS do tema ausentes' + where);
		if ($('.k7-floating').length !== 1 || !$('[data-floating-top]').length) fail('Botão "voltar ao topo" ausente' + where);
		// Prévia de links: imagem absoluta no domínio da prévia, presente no pacote.
		const ogImage = $('meta[property="og:image"]').attr('content') || '';
		const ogMatch = ogImage.match(/^https:\/\/devhenriques-preview\.vercel\.app(\/assets\/images\/[\w.-]+\.(?:jpe?g|png))$/);
		if (!ogMatch) fail('og:image ausente, relativa ou fora de JPEG/PNG' + where);
		else refs.add(ogMatch[1]);
		const wa = $('a.k7-floating__whatsapp');
		if (wa.length !== 1 || !/^https:\/\/wa\.me\/\d+/.test(wa.attr('href') || '')) fail('WhatsApp flutuante ausente ou inválido' + where);
		$('a[href]').each((_, e) => {
			const href = $(e).attr('href');
			if (/^(https?:|mailto:|tel:|#)/.test(href)) return;
			if (!href.startsWith('/')) fail('Link relativo inesperado: ' + href + where);
		});
		$('[src],[href],[srcset]').each((_, e) => {
			for (const attr of ['src', 'href']) { const v = $(e).attr(attr); if (v && v.startsWith('/') && v !== '/') refs.add(v.split(/[?#]/)[0]); }
			const s = $(e).attr('srcset');
			if (s) for (const piece of s.split(',')) { const u = piece.trim().split(/\s+/)[0]; if (u.startsWith('/')) refs.add(u); }
		});
		for (const m of $.html().matchAll(/url\((['"]?)(\/assets\/[^)'"]+)\1\)/g)) refs.add(m[2]);
	}
	for (const r of [...refs]) if (r.endsWith('/')) refs.add(r + 'index.html');
	for (const css of list.filter(f => f.endsWith('.css'))) {
		for (const m of fs.readFileSync(path.join(dir, css), 'utf8').matchAll(/url\((['"]?)(\/assets\/[^)'"]+)\1\)/g)) refs.add(m[2]);
	}
	for (const js of list.filter(f => f.endsWith('.js'))) {
		for (const m of fs.readFileSync(path.join(dir, js), 'utf8').matchAll(/["'`]\.\/([\w.-]+\.js)["'`]/g)) refs.add('/assets/js/' + m[1]);
	}
	for (const r of refs) if (!r.endsWith('/') && !list.includes(r)) fail('Recurso referenciado e ausente: ' + r);
	const expectedRoot = new Set(['/index.html', '/robots.txt', '/assets/notice.js', '/favicon.ico']);
	for (const f of list) if (!refs.has(f) && !expectedRoot.has(f)) fail('Arquivo órfão (não referenciado): ' + f);
	if (!fs.existsSync(path.join(dir, 'robots.txt')) || !/Disallow: \//.test(fs.readFileSync(path.join(dir, 'robots.txt'), 'utf8'))) fail('robots.txt sem Disallow: /');

	// Componentes da Home.
	const home = load(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'));
	if (home('.k7-brands__list:not(.k7-brands__list--copy) li').length !== 18) fail('Home: faixa de marcas sem as 18 marcas');
	if (home('.k7-brands__list--copy[aria-hidden="true"]').length !== 1) fail('Home: cópia da faixa de marcas sem aria-hidden');
	if (home('.k7-blog article').length !== 3) fail('Home: esperava 3 cards no Blog, há ' + home('.k7-blog article').length);
	if (!home('[data-reveal]').length) fail('Home: animações (data-reveal) ausentes');
	// Faixa de referências: as 4 nas duas variantes (CREA-SP, Enel e Corpo de Bombeiros na
	// pública por autorização expressa da prévia, preview-permissions.json), nesta ordem.
	// Desde 2026-12-17 (ADR-103) a faixa mostra só os logotipos: a ordem é conferida pelo texto alternativo.
	const refsNames = home('.k7-refs-band__logo img').toArray().map(e => (home(e).attr('alt') || '').trim()).join(' | ');
	if (refsNames !== 'CREA-SP | Enel | Corpo de Bombeiros | ABNT' || home('.k7-refs-band').length !== 1) fail(`Faixa de referências: esperava uma faixa com CREA-SP, Enel, Corpo de Bombeiros e ABNT; há "${refsNames}"`);
	// Avaliações de clientes (ADR-101): as 6 autorizadas, logo antes da faixa de referências.
	if (home('.k7-reviews .k7-review').length !== 6) fail('Home: esperava 6 avaliações, há ' + home('.k7-reviews .k7-review').length);
	if (isPrivate) {
		if (!list.includes('/favicon.ico')) fail('Privada: favicon ausente');
	} else if (list.includes('/favicon.ico')) fail('Pública: favicon provisório presente');

	// Contato: formulário visível, sem envio (sem <form>, campos técnicos nem script de envio).
	const contact = load(fs.readFileSync(path.join(dir, 'contato/index.html'), 'utf8'));
	const fields = ['name', 'email', 'phone', 'city', 'company', 'service', 'property', 'priority', 'period', 'message', 'consent'];
	if (contact('[data-preview-form]').length !== 1 || fields.some(n => !contact(`[data-preview-form] [name="${n}"]`).length)) fail('Contato: formulário de pedido incompleto na prévia');
	if (contact('[data-preview-form] input[type=hidden], [data-lead-form], [data-lead-submit], [name="_k7_lead_nonce"], [name="submission_token"]').length) fail('Contato: campos técnicos ou script de envio presentes');
	if (!contact('[data-preview-form] [data-preview-unavailable][data-preview-message]').length) fail('Contato: "Enviar pedido" sem o aviso da prévia');

	// Blog e artigos.
	const blog = load(fs.readFileSync(path.join(dir, 'blog/index.html'), 'utf8'));
	if (blog('.k7-card--post').length !== ARTICLES.length) fail('Blog: esperava ' + ARTICLES.length + ' artigos');
	for (const article of ARTICLES) {
		const $ = load(fs.readFileSync(path.join(dir, article, 'index.html'), 'utf8'));
		if (!$('.k7-post-cover img').length) fail('Artigo sem capa: ' + article);
		if ($('.k7-related--post .k7-card--post').length !== 3) fail('Artigo sem os 3 "Outros artigos": ' + article);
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
