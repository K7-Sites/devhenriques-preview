// Validação em navegador das variantes exportadas, página a página, contra o WordPress local.
//
// Uso: node check.mjs [public|private]   (padrão: as duas)
// Por página e largura (390, 768, 1440): mesma sequência de seções do WordPress, sem rolagem
// horizontal, fonte Archivo carregada, todas as imagens decodificadas, nenhum erro de console
// nem resposta 4xx/5xx, nenhum recurso externo carregado, noindex, links internos resolvidos
// no estático, galerias com o mesmo número de fotos. Capturas em evidence/ (fora do Git).
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyVariant, verifyRepository, ROUTES } from './verify.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const requested = process.argv[2] ? [process.argv[2]] : ['public', 'private'];
const folders = { public: 'public', private: 'private-review' };
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.txt': 'text/plain' };
const evidence = path.join(root, 'evidence');
fs.mkdirSync(evidence, { recursive: true });
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => fs.existsSync(p));
const browser = await chromium.launch(chrome ? { executablePath: chrome } : { channel: 'msedge' });
let failures = 0;

try {
	for (const variant of requested) {
		const dir = path.join(root, folders[variant]);
		const problems = [...verifyVariant(dir, variant), ...verifyRepository()];
		if (problems.length) { console.error(`verify.mjs reprovou ${variant}:\n- ` + problems.join('\n- ')); process.exit(1); }

		const server = http.createServer((req, res) => {
			const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
			const file = path.resolve(dir, '.' + (pathname.endsWith('/') ? pathname + 'index.html' : pathname));
			if (!file.startsWith(dir + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
			res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
			fs.createReadStream(file).pipe(res);
		});
		await new Promise(r => server.listen(0, '127.0.0.1', r));
		const preview = 'http://127.0.0.1:' + server.address().port;
		const status = async p => (await fetch(preview + p)).status;

		for (const route of ROUTES) {
			for (const width of [390, 768, 1440]) {
				const issues = [];
				const measure = async (base, isPreview) => {
					const page = await browser.newPage({ viewport: { width, height: 900 } });
					await page.emulateMedia({ reducedMotion: 'reduce' });
					const errors = [];
					page.on('pageerror', e => errors.push(e.message));
					page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
					page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
					if (isPreview) await page.route('**/*', r => {
						if (new URL(r.request().url()).origin === preview) return r.continue();
						errors.push('Recurso externo: ' + r.request().url()); return r.abort();
					});
					await page.goto(base + route, { waitUntil: 'load' });
					await page.evaluate(async () => {
						await document.fonts.ready;
						document.querySelectorAll('img').forEach(i => { i.loading = 'eager'; });
						await Promise.all([...document.images].map(i => i.decode().catch(() => {})));
					});
					const data = await page.evaluate(() => ({
						sections: [...document.querySelectorAll('main section')].map(s => s.classList[0]),
						overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
						font: document.fonts.check('16px Archivo'),
						broken: [...document.images].filter(i => !i.complete || !i.naturalWidth).map(i => i.getAttribute('src')),
						gallery: document.querySelectorAll('.k7-gallery__item').length,
						robots: document.querySelector('meta[name=robots]')?.content,
						links: [...document.querySelectorAll('a[href^="/"]')].map(a => a.getAttribute('href')),
						unavailable: document.querySelectorAll('a[data-preview-unavailable]').length,
					}));
					if (isPreview && width === 390 || isPreview && width === 1440) await page.screenshot({ fullPage: true, path: path.join(evidence, `${variant}${route.replace(/\//g, '_') || '_'}${width}.png`) });
					if (isPreview && data.unavailable) {
						await page.locator('a[data-preview-unavailable]').first().evaluate(a => a.click());
						if (!(await page.locator('#preview-note').isVisible())) issues.push('aviso de página indisponível não apareceu');
					}
					if (isPreview && width === 390 && await page.locator('[data-mobile-nav-open]').first().isVisible()) {
						await page.locator('[data-mobile-nav-open]').first().click();
						await page.locator('[data-mobile-nav-close]').click();
					}
					await page.close();
					return { ...data, errors };
				};
				const wp = await measure('http://devhenriques.test', false);
				const st = await measure(preview, true);
				if (JSON.stringify(st.sections) !== JSON.stringify(wp.sections)) issues.push('seções diferentes do WordPress: ' + st.sections.join(',') + ' × ' + wp.sections.join(','));
				if (st.overflow > 0) issues.push('rolagem horizontal');
				if (!st.font) issues.push('fonte Archivo não carregou');
				if (st.broken.length) issues.push('imagens sem carregar: ' + st.broken.join(', '));
				if (st.gallery !== wp.gallery) issues.push(`galeria ${st.gallery} × ${wp.gallery} no WordPress`);
				if (st.robots !== 'noindex, nofollow, noarchive') issues.push('robots: ' + st.robots);
				if (st.errors.length) issues.push('erros: ' + st.errors.join(' | '));
				for (const link of [...new Set(st.links)]) {
					const p = link.split('#')[0].split('?')[0];
					if (p && (await status(p)) !== 200) issues.push('link interno quebrado: ' + link);
				}
				failures += issues.length;
				console.log(`${variant} ${route} ${width}px · ${st.sections.length} seções · ${new Set(st.links).size} links internos · galeria ${st.gallery} → ${issues.length ? issues.join('; ') : 'ok'}`);
			}
		}
		server.close();
	}
} finally {
	await browser.close();
}
console.log('problemas: ' + failures);
process.exit(failures ? 1 : 0);
