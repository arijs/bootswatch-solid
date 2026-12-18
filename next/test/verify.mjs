#!/usr/bin/env node
/**
 * Verifica no Chromium que o CSS gerado estiliza igual ao Bootstrap/Bootswatch
 * original: mesma marcação, e o estilo COMPUTADO de cada elemento (e dos seus
 * `::before`/`::after`) tem de ser idêntico, propriedade por propriedade.
 *
 *   original   <body> com o bootstrap.css do tema
 *   gerado     <div class="raiz tema"> com o CSS gerado; classes trocadas pelo mapa
 *              de nomes; no modo `stamped`, a classe do tema em cada elemento
 *
 * Roda em claro e escuro (`data-bs-theme`), e por fim confere temas aninhados.
 *
 *   node test/verify.mjs [--theme=darkly,flatly] [--quick]
 */

import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import { listThemes, loadSources, sourceLocator, VARIANTS } from '../bin/build.mjs'
import { createGenerator, emitRules, resolveUsed } from '../src/index.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const HERE = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const arg = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)

/** Função de hash "do usuário", para exercitar a opção: reversível, logo sem colisões. */
const customHash = (name, { kind }) =>
	`${kind[0]}_${name.replace(/[^a-z0-9]/gi, (c) => `_${c.charCodeAt(0).toString(16)}`)}`

const CONFIGS = {
	...VARIANTS,
	// Combinações que só o gerador produz (não saem pré-compiladas).
	'scope+prefixo+hash próprio': { scope: 'native', prefix: 'x-', classHash: customHash },
	'carimbado+prefixo': { scope: 'stamped', prefix: 'x-', varPrefix: 'x-' },
}
const EXTRA_THEMES = ['bootstrap', 'darkly', 'sketchy']
const MODES = ['light', 'dark']

// Sem rede no teste: as fontes da web ficam de fora dos dois lados.
const offline = (css) => css.replace(/@import url\([^)]*\);?/g, '')
const fixture = await readFile(path.join(HERE, 'fixture.html'), 'utf8')

/** `css`: um CSS ou vários; cada um vira um `<style>` (como arquivos separados). */
const page_ = (css, body, htmlAttrs = '') =>
	`<!doctype html><html ${htmlAttrs}><head><meta charset="utf-8">${[css]
		.flat()
		.map((c) => `<style>${offline(c)}</style>`)
		.join('')}</head>${body}</html>`

/** Roda na página: estilo computado de cada elemento do contêiner. */
function collect({ selector, index = 0, own = null, keyframes, vars }) {
	const back = new Map(Object.entries(keyframes).map(([from, to]) => [to, from]))
	const varBack = new Map(Object.entries(vars).map(([from, to]) => [to, from]))
	const snapshot = (el, pseudo) => {
		const cs = getComputedStyle(el, pseudo)
		const out = {}
		for (const prop of cs) {
			let value = cs.getPropertyValue(prop)
			if (prop === 'animation-name' || prop.startsWith('--'))
				value = value.replace(/[^,\s]+/g, (n) => back.get(n) ?? n)
			// O Chromium lista também as custom properties: compara pelo nome de origem.
			out[varBack.get(prop) ?? prop] = value
		}
		return out
	}
	// Tira o tempo da comparação: transições no fim, animações paradas no início.
	for (const animation of document.getAnimations()) {
		if (animation instanceof CSSTransition) animation.finish()
		else {
			animation.pause()
			animation.currentTime = 0
		}
	}
	const container = document.querySelectorAll(selector)[index]
	// `own`: só os elementos cujo ancestral mais próximo com esse seletor é o contêiner.
	const mine = (el) => !own || el.parentElement.closest(own) === container
	return [...container.querySelectorAll('*')].filter(mine).map((el) => ({
		tag: el.tagName.toLowerCase(),
		styles: [snapshot(el, null), snapshot(el, '::before'), snapshot(el, '::after')],
	}))
}

/**
 * Roda na página: aplica à marcação do Bootstrap o que o pacote exige — nomes
 * finais, carimbo, classe do tema (modo carimbado) e classe do elemento
 * (`<button>` → `el-button`), na ordem canônica: carimbo, tema, elemento, resto.
 */
function applyNames({ selector, classes, elements, stamp, themed }) {
	const unknown = new Set()
	const own = (el, theme) => {
		const out = []
		if (stamp) out.push(stamp)
		if (themed) out.push(theme)
		const tag = elements[el.tagName.toLowerCase()]
		if (tag) out.push(tag)
		return out
	}
	for (const root of document.querySelectorAll(selector)) {
		const theme = root.dataset.stamp
		for (const el of root.querySelectorAll('*')) {
			if (el.closest('[data-stamp]') !== root) continue
			const mapped = []
			for (const cls of el.classList) {
				if (cls in classes) mapped.push(classes[cls])
				else {
					unknown.add(cls)
					mapped.push(cls)
				}
			}
			el.className = [...own(el, theme), ...mapped].join(' ')
		}
		root.className = [...own(root, theme), ...root.classList].join(' ')
	}
	return [...unknown]
}

// Posição usada de elementos posicionados: depende de onde o bloco cai na página.
const POSITIONAL = /^(top|bottom|left|right|inset-.*)$/

function diff(a, b, { positional = true } = {}) {
	const out = []
	if (a.length !== b.length) return [`contagem de elementos: ${a.length} × ${b.length}`]
	for (let i = 0; i < a.length; i++) {
		a[i].styles.forEach((style, k) => {
			for (const prop of Object.keys(style)) {
				const other = b[i].styles[k][prop]
				if (!positional && POSITIONAL.test(prop)) continue
				if (style[prop] !== other)
					out.push(
						`#${i} <${a[i].tag}>${['', '::before', '::after'][k]} ${prop}: ${style[prop]} × ${other}`,
					)
			}
		})
	}
	return out
}

const themes = arg('theme')?.split(',') ?? (await listThemes())
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1000, height: 800 } })
page.on('crash', () => console.log('!! a página caiu'))
page.on('framenavigated', (f) => f.url() !== 'about:blank' && console.log('!! navegou', f.url()))
const sources = await loadSources([...new Set([...themes, ...EXTRA_THEMES])])

// Referência: Bootstrap/Bootswatch original, por tema e modo.
const reference = new Map()
async function referenceOf(theme, mode) {
	const key = `${theme}/${mode}`
	if (!reference.has(key)) {
		await page.setContent(
			page_(sources.get(theme), `<body>${fixture}</body>`, `data-bs-theme="${mode}"`),
		)
		reference.set(
			key,
			await page.evaluate(collect, { selector: 'body', keyframes: {}, vars: {} }),
		)
	}
	return reference.get(key)
}

let failures = 0
let checked = 0
const report = (label, problems) => {
	if (problems.length === 0) return
	failures++
	console.log(`✘ ${label}: ${problems.length} diferença(s)`)
	for (const p of problems.slice(0, Number(arg('max') ?? 6))) console.log(`    ${p}`)
}

for (const [name, options] of Object.entries(CONFIGS)) {
	if (arg('config') && arg('config') !== name) continue
	const preset = name in VARIANTS
	const list =
		preset && !args.includes('--quick') ? themes : EXTRA_THEMES.filter((t) => sources.has(t))
	// A base é o que os temas DESTE build têm em comum.
	const subset = new Map([...sources].filter(([t]) => list.includes(t)))
	const { files, names, manifest, rules } = createGenerator(options).build({
		sources: subset,
		sourceAt: await sourceLocator(subset),
	})
	const base = files.get('base/all.css')
	const built = new Map(
		list.map((t) => [t, { css: files.get(`themes/${t}.css`), scopeClass: names.themes[t] }]),
	)
	const marks = {
		elements: names.elements,
		stamp: names.stamp,
		themed: options.scope === 'stamped',
	}
	let elements = 0

	for (const theme of list) {
		const { css, scopeClass } = built.get(theme)
		for (const mode of MODES) {
			const root = `<div id="root" class="${scopeClass} ${names.root.vars} ${names.root.body}" data-stamp="${scopeClass}" data-bs-theme="${mode}">${fixture}</div>`
			await page.setContent(page_([base, css], `<body style="margin:0">${root}</body>`), {
				waitUntil: 'load',
			})
			const unknown = await page.evaluate(applyNames, {
				selector: '#root',
				classes: names.classes,
				...marks,
			})
			if (unknown.length) report(`${name} ${theme}: classes do fixture fora do CSS`, unknown)
			const got = await page.evaluate(collect, {
				selector: '#root',
				keyframes: names.keyframes,
				vars: names.vars,
			})
			const want = await referenceOf(theme, mode)
			elements = got.length
			checked += got.length
			report(`${name} · ${theme} · ${mode}`, diff(want, got))
		}
	}

	// A base carregada família por família, na ordem do manifesto, e o tema ANTES
	// dela: tem de dar o mesmo que o `all.css` seguido do tema.
	{
		const theme = list.includes('darkly') ? 'darkly' : list[0]
		const { css, scopeClass } = built.get(theme)
		const pieces = manifest.order.map((family) => files.get(manifest.families[family].file))
		const root = `<div id="root" class="${scopeClass} ${names.root.vars} ${names.root.body}" data-stamp="${scopeClass}" data-bs-theme="dark">${fixture}</div>`
		await page.setContent(page_([css, ...pieces], `<body style="margin:0">${root}</body>`), {
			waitUntil: 'load',
		})
		await page.evaluate(applyNames, { selector: '#root', classes: names.classes, ...marks })
		const got = await page.evaluate(collect, {
			selector: '#root',
			keyframes: names.keyframes,
			vars: names.vars,
		})
		checked += got.length
		report(
			`${name} · ${theme} · dark · por família, tema primeiro`,
			diff(await referenceOf(theme, 'dark'), got),
		)
	}

	// CSS enxuto: só as regras das classes que a marcação usa (base e tema), tem de
	// estilizar igual ao CSS inteiro.
	{
		const theme = list.includes('darkly') ? 'darkly' : list[0]
		const { scopeClass } = built.get(theme)
		const inUse = new Set(['body', 'el-div'])
		for (const [, value] of fixture.matchAll(/\sclass="([^"]*)"/g))
			for (const cls of value.split(/\s+/).filter(Boolean)) inUse.add(cls)
		if (names.explicit)
			for (const [, tag] of fixture.matchAll(/<([a-z][a-z0-9]*)/g))
				if (tag in names.elements) inUse.add(`el-${tag}`)
		const { used } = resolveUsed(names, inUse)
		const lean = emitRules(rules.themes.get(theme), used)
		const leanBase = emitRules(rules.base, used, { references: lean.css })
		for (const mode of MODES) {
			const root = `<div id="root" class="${scopeClass} ${names.root.vars} ${names.root.body}" data-stamp="${scopeClass}" data-bs-theme="${mode}">${fixture}</div>`
			await page.setContent(
				page_([leanBase.css, lean.css], `<body style="margin:0">${root}</body>`),
				{ waitUntil: 'load' },
			)
			await page.evaluate(applyNames, { selector: '#root', classes: names.classes, ...marks })
			const got = await page.evaluate(collect, {
				selector: '#root',
				keyframes: names.keyframes,
				vars: names.vars,
			})
			checked += got.length
			report(
				`${name} · ${theme} · ${mode} · enxuto (${leanBase.rules} de ${leanBase.total} regras da base)`,
				diff(await referenceOf(theme, mode), got),
			)
		}
		const kb = (css) => `${(Buffer.byteLength(css) / 1024).toFixed(0)} KB`
		console.log(
			`${name}: enxuto ${kb(leanBase.css)} + ${kb(lean.css)} (inteiro ${kb(base)} + ${kb(built.get(theme).css)})`,
		)
	}

	// Nenhum estilo implícito: a mesma marcação SEM classe nenhuma, dentro de uma raiz
	// de tema, tem de sair como numa página sem CSS. A raiz leva só tema + `vars`; o
	// que ela repassa por herança (custom properties, `color-scheme`, `accent-color`)
	// não é estilo aplicado ao elemento.
	if (names.explicit) {
		const theme = list.includes('darkly') ? 'darkly' : list[0]
		const bare = fixture.replace(/\sclass="[^"]*"/g, '')
		const snapshot = async (css, attrs) => {
			await page.setContent(
				page_(css, `<body style="margin:0"><div id="root" ${attrs}>${bare}</div></body>`),
				{ waitUntil: 'load' },
			)
			return page.evaluate(collect, { selector: '#root', keyframes: {}, vars: {} })
		}
		const themed = await snapshot(
			[base, built.get(theme).css],
			`class="${built.get(theme).scopeClass} ${names.root.vars}"`,
		)
		// O que a raiz (que TEM classes) repassa por herança vale também na referência.
		const inherited = await page.evaluate(() => {
			const cs = getComputedStyle(document.getElementById('root'))
			return `color-scheme:${cs.colorScheme};accent-color:${cs.accentColor}`
		})
		const plain = await snapshot([], `style="${inherited}"`)
		checked += themed.length
		report(
			`${name} · ${theme} · marcação sem classes não recebe estilo`,
			diff(plain, themed).filter((d) => !/ --[\w-]+: /.test(d)),
		)
	}

	// Temas aninhados: cada bloco tem de sair igual ao seu tema sozinho.
	const nest = [
		// O mesmo tema duas vezes, claro por fora e escuro por dentro. (O inverso
		// herda um defeito do Bootstrap: `[data-bs-theme=dark] select` casa com
		// qualquer ancestral escuro, mesmo com um bloco claro no meio.)
		['darkly', 'light'],
		['bootstrap', 'dark'],
		['sketchy', 'light'],
		['darkly', 'dark'],
	].filter(([t]) => built.has(t))
	const block = ([theme, mode], inner) => {
		const cls = built.get(theme).scopeClass
		return `<div class="${cls} ${names.root.vars} ${names.root.body} nest" data-stamp="${cls}" data-bs-theme="${mode}">${fixture}${inner}</div>`
	}
	const html = nest.reduceRight((inner, level) => block(level, inner), '')
	const css = [base, ...[...new Set(nest.map(([t]) => t))].map((t) => built.get(t).css)]
	await page.setContent(page_(css, `<body style="margin:0">${html}</body>`), {
		waitUntil: 'load',
	})
	await page.evaluate(applyNames, { selector: '.nest', classes: names.classes, ...marks })
	for (let level = 0; level < nest.length; level++) {
		const [theme, mode] = nest[level]
		// Um nível por vez: o estilo computado de todos de uma vez é grande demais.
		const got = (
			await page.evaluate(collect, {
				selector: '.nest',
				index: level,
				own: '.nest',
				keyframes: names.keyframes,
				vars: names.vars,
			})
		).slice(0, elements)
		checked += got.length
		report(
			`${name} · aninhado nível ${level + 1} (${theme} ${mode})`,
			diff(await referenceOf(theme, mode), got, { positional: false }),
		)
	}
	console.log(
		`${name}: ${list.length} tema(s) × ${MODES.length} modos + ${nest.length} níveis aninhados`,
	)
}

await browser.close()
console.log(
	`\n${checked} elementos conferidos (cada um com ::before e ::after) — ${failures} caso(s) com diferença`,
)
process.exit(failures ? 1 : 0)
