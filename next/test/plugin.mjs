#!/usr/bin/env node
/**
 * Confere o plugin Vite e o helper Solid no app de exemplo (`example/`):
 *
 *   - builda o app duas vezes: com o plugin (CSS enxuto) e sem (CSS inteiro);
 *   - abre os dois no Chromium e compara o estilo COMPUTADO de cada elemento (e
 *     `::before`/`::after`), no tema inicial, depois de trocar de tema e de modo;
 *   - confere que o app está de fato estilizado e que o CSS encolheu.
 *
 *   (cd example && npm install) && node test/plugin.mjs
 */

import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
// `--example=<pasta>`: outra cópia do app (o teste do pacote instalado usa).
const EXAMPLE = path.resolve(
	process.argv.find((a) => a.startsWith('--example='))?.slice(10) ??
		path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'example'),
)
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

function build(out, purge) {
	execFileSync(
		path.join(EXAMPLE, 'node_modules', '.bin', 'vite'),
		['build', '--logLevel', 'warn'],
		{
			cwd: EXAMPLE,
			env: { ...process.env, BSW_OUT: out, BSW_PURGE: purge ? '1' : '0' },
			stdio: 'inherit',
		},
	)
	const assets = path.join(EXAMPLE, out, 'assets')
	const css = readdirSync(assets).filter((f) => f.endsWith('.css'))
	return {
		dir: path.join(EXAMPLE, out),
		files: css,
		bytes: css.reduce((n, f) => n + statSync(path.join(assets, f)).size, 0),
	}
}

const serve = (dir) =>
	new Promise((resolve) => {
		const server = createServer((req, res) => {
			const file = path.join(dir, req.url === '/' ? 'index.html' : req.url.split('?')[0])
			try {
				res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'text/plain' })
				res.end(readFileSync(file))
			} catch {
				res.writeHead(404).end()
			}
		})
		server.listen(0, '127.0.0.1', () => resolve(server))
	})

/** Roda na página: estilo computado de todos os elementos do app. */
function collect() {
	for (const animation of document.getAnimations()) {
		if (animation instanceof CSSTransition) animation.finish()
		else {
			animation.pause()
			animation.currentTime = 0
		}
	}
	const snapshot = (el, pseudo) => {
		const cs = getComputedStyle(el, pseudo)
		const out = {}
		for (const prop of cs) out[prop] = cs.getPropertyValue(prop)
		return out
	}
	return [...document.querySelectorAll('#app *')].map((el) => ({
		tag: el.tagName.toLowerCase(),
		styles: [snapshot(el, null), snapshot(el, '::before'), snapshot(el, '::after')],
	}))
}

function diff(a, b) {
	if (a.length !== b.length) return [`contagem de elementos: ${a.length} × ${b.length}`]
	const out = []
	for (let i = 0; i < a.length; i++)
		a[i].styles.forEach((style, k) => {
			const other = b[i].styles[k]
			for (const prop of new Set([...Object.keys(style), ...Object.keys(other)]))
				if (style[prop] !== other[prop])
					out.push(
						`#${i} <${a[i].tag}>${['', '::before', '::after'][k]} ${prop}: ${style[prop]} × ${other[prop]}`,
					)
		})
	return out
}

let failed = 0
const check = (label, ok, detail = '') => {
	if (!ok) failed++
	console.log(`${ok ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}
const kb = (n) => `${(n / 1024).toFixed(0)} KB`

const full = build('dist/full', false)
const lean = build('dist/purged', true)
check(
	`CSS do build: ${kb(full.bytes)} → ${kb(lean.bytes)}`,
	lean.bytes < full.bytes / 2 && lean.files.length === full.files.length,
)
// O nome do arquivo acompanha o conteúdo enxuto.
check(
	'os CSS enxutos têm nome diferente dos inteiros',
	lean.files.every((f) => !full.files.includes(f)),
	lean.files.join(', '),
)

const browser = await chromium.launch()
const STEPS = [
	['tema inicial (bootstrap, claro)', async () => {}],
	[
		'troca para darkly',
		async (page) => {
			await page.click('[data-choose=darkly]')
			await page.waitForSelector('[data-theme=darkly]')
		},
	],
	[
		'modo escuro',
		async (page) => {
			await page.click('[data-mode]')
			await page.waitForSelector('[data-root=outer][data-bs-theme=dark]')
		},
	],
]
const open = async (dir) => {
	const server = await serve(dir)
	const page = await browser.newPage({ viewport: { width: 1000, height: 800 } })
	const errors = []
	page.on('pageerror', (e) => errors.push(String(e)))
	// Sem rede no teste: as fontes da web ficam de fora dos dois lados (carregadas em
	// momentos diferentes, mudam a altura das linhas entre uma coleta e outra).
	// Respondidas com um CSS vazio: um `@import` que falha faz o `import()` do tema falhar.
	await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
		route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
	)
	page.on('requestfailed', (r) => errors.push(`falhou: ${r.url()}`))
	page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()}: ${r.url()}`))
	await page.goto(`http://127.0.0.1:${server.address().port}/`)
	await page.waitForSelector('[data-ready]')
	return { page, server, errors }
}
const a = await open(full.dir)
const b = await open(lean.dir)
let checked = 0
for (const [label, step] of STEPS) {
	await step(a.page)
	await step(b.page)
	const want = await a.page.evaluate(collect)
	const got = await b.page.evaluate(collect)
	checked += got.length
	const problems = diff(want, got)
	check(`${label}: enxuto = inteiro (${got.length} elementos)`, problems.length === 0)
	for (const p of problems.slice(0, 8)) console.log(`    ${p}`)
}
// O app está de fato estilizado (e não "igual" porque nada carregou).
const styled = await b.page.evaluate(() => {
	const outer = document.querySelector('[data-root=outer] button')
	const inner = document.querySelector('[data-root=inner] button')
	const css = (el) => getComputedStyle(el)
	return {
		outerBg: css(outer).backgroundColor,
		innerFont: css(inner).fontFamily,
		outerFont: css(outer).fontFamily,
		rootClasses: document.querySelector('[data-root=outer]').className.split(' ').length,
		buttonClasses: outer.className.split(' ').length,
	}
})
check(
	'o botão tem fundo e os dois temas diferem na fonte',
	styled.outerBg !== 'rgba(0, 0, 0, 0)' && styled.innerFont !== styled.outerFont,
	JSON.stringify(styled),
)
// Carimbado: raiz = carimbo + tema + vars + body; botão = carimbo + tema + as 3 dele.
check(
	'cx e root montam as classes do modo carimbado',
	styled.rootClasses === 4 && styled.buttonClasses === 5,
)
check(
	'sem erros na página',
	a.errors.length + b.errors.length === 0,
	[...a.errors, ...b.errors].join('; '),
)

await browser.close()
a.server.close()
b.server.close()
console.log(`\n${checked} elementos conferidos`)
process.exit(failed ? 1 : 0)
