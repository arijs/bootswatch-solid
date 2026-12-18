#!/usr/bin/env node
/**
 * Spike: compara o CSS direto (scripts/css-direct/build.mjs) com o CSS que o
 * vanilla-extract gerou (pacote @arijs/bootswatch-ve já construído/publicado).
 *
 *   node scripts/css-direct/compare.mjs --ref=<pacote>/themes [--mine=dist-direct] [--theme=x]
 *
 * Os hashes são diferentes por construção, então a comparação é por
 * ALFA-EQUIVALÊNCIA: as duas saídas têm de ser idênticas a menos de uma
 * renomeação consistente de classes e custom properties. O script constrói essa
 * renomeação (símbolo ↔ hash do VE) enquanto alinha as regras e acusa qualquer
 * par que a contradiga.
 *
 * O VE move toda regra condicional (@media/@supports) para o FIM do arquivo e
 * funde as de mesma query; o CSS direto mantém a ordem da fonte. Por isso as
 * regras são alinhadas por contexto: sequência das regras simples + uma
 * sequência por query. O efeito dessa diferença de ordem é medido à parte
 * (`reordenações com efeito`).
 */

import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

import { parse } from '@adobe/css-tools'

const args = process.argv.slice(2)
const arg = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const REF = arg('ref')
const MINE = path.resolve(arg('mine') ?? 'dist-direct')
const ONLY = arg('theme')
const VERBOSE = args.includes('--verbose')
if (!REF) {
	console.error('uso: compare.mjs --ref=<dir com themes/<tema>/*.css do pacote VE>')
	process.exit(2)
}

// Arquivos do pacote que não vêm do conversor literal (fontes .css.ts próprias).
const NOT_LITERAL = new Set(['index.css', 'scope.css', 'public-vars.css'])
// build-package.mjs renomeia estas vars locais depois do VE; desfaz p/ comparar.
const LOCAL_VAR_RENAMES = {
	'--bufrx': '--bs-focus-ring-x',
	'--bufry': '--bs-focus-ring-y',
	'--bufrb': '--bs-focus-ring-blur',
	'--built': '--bs-icon-link-transform',
}

const TOKEN = /\.(?=[A-Za-z_])[\w-]+|--[\w-]+/g

/** CSS → lista plana [{ ctx, selector, decls: [[prop, value]] }] na ordem do arquivo. */
function flatten(cssText) {
	const out = []
	const walk = (rules, ctx) => {
		for (const node of rules ?? []) {
			if (node.type === 'rule') {
				out.push({
					ctx,
					selector: node.selectors.join(', '),
					decls: node.declarations
						.filter((d) => d.type === 'declaration')
						.map((d) => [d.property, d.value]),
				})
			} else if (node.type === 'media') walk(node.rules, `${ctx}@media ${node.media}`)
			else if (node.type === 'supports') walk(node.rules, `${ctx}@supports ${node.supports}`)
			else if (node.type === 'container')
				walk(node.rules, `${ctx}@container ${node.container}`)
			else if (node.type === 'keyframes') {
				for (const kf of node.keyframes ?? []) {
					if (kf.type !== 'keyframe') continue
					out.push({
						ctx: `${ctx}@keyframes ${node.name}`,
						selector: kf.values.join(', '),
						decls: kf.declarations
							.filter((d) => d.type === 'declaration')
							.map((d) => [d.property, d.value]),
					})
				}
			}
		}
	}
	walk(parse(cssText).stylesheet.rules, '')
	return out
}

/**
 * Ordem canônica das declarações de uma regra. Desfaz duas reordenações do VE que
 * não mudam o resultado: o bloco `vars` sai antes das props, e `content` sai antes
 * das demais props. Declarações de propriedades diferentes não disputam cascata.
 */
const canonicalDecls = (decls) => [
	...decls.filter(([p]) => p.startsWith('--')),
	...decls.filter(([p]) => p === 'content'),
	...decls.filter(([p]) => !p.startsWith('--') && p !== 'content'),
]

/**
 * Agrupa por contexto. Dentro de um contexto CONDICIONAL o VE funde regras de
 * mesmo seletor na posição da primeira; aplica a mesma fusão nos dois lados
 * (`mergeConditional`) para alinhar — o efeito disso entra em `reorderHazards`.
 */
function byContext(rules) {
	const m = new Map()
	for (const r of rules) {
		if (!m.has(r.ctx)) m.set(r.ctx, [])
		const list = m.get(r.ctx)
		const prev =
			r.ctx && !r.ctx.startsWith('@keyframes') && list.find((x) => x.selector === r.selector)
		if (prev) {
			for (const [p, v] of r.decls) {
				const at = prev.decls.findIndex(([q]) => q === p)
				if (at >= 0) prev.decls[at] = [p, v]
				else prev.decls.push([p, v])
			}
		} else list.push({ ...r, decls: [...r.decls] })
	}
	return m
}

// Renomeação global (todos os temas): nome meu ↔ nome do VE.
const mineToRef = new Map()
const refToMine = new Map()
const conflicts = new Map() // descrição → contagem

/**
 * a = texto meu, b = texto do VE: mesma forma, e os nomes casam com a renomeação.
 * Pares novos vão para `pending`; só entram na renomeação global se a regra
 * inteira bater (uma regra desalinhada não pode contaminar a bijeção).
 */
function unify(a, b, pending) {
	const ta = a.match(TOKEN) ?? []
	const tb = b.match(TOKEN) ?? []
	if (a.replace(TOKEN, '§') !== b.replace(TOKEN, '§') || ta.length !== tb.length) return 'forma'
	for (let i = 0; i < ta.length; i++) {
		const x = ta[i]
		const y = LOCAL_VAR_RENAMES[tb[i]] ?? tb[i]
		const known = mineToRef.get(x) ?? pending.fwd.get(x)
		const back = refToMine.get(y) ?? pending.bwd.get(y)
		if (known === undefined && back === undefined) {
			pending.fwd.set(x, y)
			pending.bwd.set(y, x)
		} else if (known !== y || back !== x) {
			return `${x} ↔ ${y} (já: ${x}→${known ?? '∅'}, ${y}←${back ?? '∅'})`
		}
	}
	return null
}

function sameRule(mine, ref) {
	const pending = { fwd: new Map(), bwd: new Map() }
	const a = canonicalDecls(mine.decls)
	const b = canonicalDecls(ref.decls)
	let err = unify(mine.selector, ref.selector, pending)
	if (!err && a.length !== b.length) err = 'forma'
	for (let i = 0; !err && i < a.length; i++) {
		err = unify(`${a[i][0]}: ${a[i][1]}`, `${b[i][0]}: ${b[i][1]}`, pending)
	}
	if (err) {
		if (err !== 'forma') conflicts.set(err, (conflicts.get(err) ?? 0) + 1)
		return false
	}
	for (const [x, y] of pending.fwd) mineToRef.set(x, y)
	for (const [y, x] of pending.bwd) refToMine.set(y, x)
	return true
}

/**
 * Regras condicionais que, na FONTE, vêm ANTES de uma regra simples com o mesmo
 * seletor e alguma propriedade em comum: é onde mover a condicional para o fim
 * (o que o VE faz) inverte quem vence a cascata.
 */
function reorderHazards(rules) {
	const hazards = []
	const pending = new Map() // selector → [{ctx, props}]
	for (const r of rules) {
		if (r.ctx.startsWith('@keyframes')) continue
		const props = new Set(r.decls.map(([p]) => p))
		if (r.ctx) {
			if (!pending.has(r.selector)) pending.set(r.selector, [])
			pending.get(r.selector).push({ ctx: r.ctx, props })
		} else {
			for (const c of pending.get(r.selector) ?? []) {
				const shared = [...props].filter((p) => c.props.has(p))
				if (shared.length) hazards.push({ selector: r.selector, ctx: c.ctx, shared })
			}
		}
	}
	return hazards
}

const totals = {
	themes: 0,
	files: 0,
	rules: 0,
	equal: 0,
	diff: 0,
	onlyMine: 0,
	onlyRef: 0,
	hazards: 0,
	contractRules: 0,
}
const problems = []
const hazardSamples = []

const themes = (await readdir(path.join(MINE, 'themes'))).filter((t) => !ONLY || t === ONLY).sort()
for (const theme of themes) {
	totals.themes++
	const mineDir = path.join(MINE, 'themes', theme)
	const refDir = path.join(REF, theme)
	const mineFiles = new Set(await readdir(mineDir))
	const refFiles = new Set(
		(await readdir(refDir)).filter((f) => f.endsWith('.css') && !NOT_LITERAL.has(f)),
	)
	// Classe de scope do tema no pacote VE (`var <tema>Scope = "b…"`).
	const refScope = `.${(await readFile(path.join(refDir, 'scope.js'), 'utf8')).match(/= "(\w+)"/)[1]}`
	let themeDiff = 0
	for (const f of [...new Set([...mineFiles, ...refFiles])].sort()) {
		totals.files++
		const mine = mineFiles.has(f) ? flatten(await readFile(path.join(mineDir, f), 'utf8')) : []
		const refAll = refFiles.has(f) ? flatten(await readFile(path.join(refDir, f), 'utf8')) : []
		// Regras com classe mas SEM o scope do tema não vêm do conversor: são os
		// `style({...})` com estilo dos módulos de contract (molduras de demo), que o
		// code-split do Vite despeja no CSS de alguma família. Fora do escopo do spike.
		const ref = refAll.filter(
			(r) =>
				r.ctx.startsWith('@keyframes') ||
				!/\.[A-Za-z_]/.test(r.selector) ||
				r.selector.includes(refScope),
		)
		totals.contractRules += refAll.length - ref.length
		const hz = reorderHazards(mine)
		totals.hazards += hz.length
		for (const h of hz)
			if (hazardSamples.length < 8) hazardSamples.push({ theme, file: f, ...h })

		const a = byContext(mine)
		const b = byContext(ref)
		for (const ctx of new Set([...a.keys(), ...b.keys()])) {
			const ra = a.get(ctx) ?? []
			const rb = b.get(ctx) ?? []
			const n = Math.min(ra.length, rb.length)
			for (let i = 0; i < n; i++) {
				totals.rules++
				if (sameRule(ra[i], rb[i])) totals.equal++
				else {
					totals.diff++
					themeDiff++
					if (problems.length < 40)
						problems.push({ theme, file: f, ctx, i, mine: ra[i], ref: rb[i] })
				}
			}
			totals.onlyMine += ra.length - n
			totals.onlyRef += rb.length - n
			if (ra.length !== rb.length) {
				themeDiff++
				if (problems.length < 40)
					problems.push({ theme, file: f, ctx, count: [ra.length, rb.length] })
			}
		}
	}
	console.log(
		`${theme.padEnd(12)} ${themeDiff === 0 ? '✔ equivalente' : `✘ ${themeDiff} divergência(s)`}`,
	)
}

console.log('\n=== resumo ===')
console.log(`temas: ${totals.themes}   arquivos de família: ${totals.files}`)
console.log(
	`regras alinhadas: ${totals.rules}   iguais: ${totals.equal}   diferentes: ${totals.diff}`,
)
console.log(`só no direto: ${totals.onlyMine}   só no VE: ${totals.onlyRef}`)
console.log(`regras de módulos de contract ignoradas no VE (sem scope): ${totals.contractRules}`)
console.log(`renomeação: ${mineToRef.size} nomes (bijeção) — conflitos: ${conflicts.size}`)
console.log(
	`reordenações com efeito (condicional antes de simples, mesmo seletor e prop): ${totals.hazards}`,
)
if (conflicts.size) {
	console.log('\n--- conflitos de renomeação ---')
	for (const [k, n] of [...conflicts].slice(0, 30)) console.log(`  ${n}× ${k}`)
}
if (problems.length) {
	console.log('\n--- primeiras divergências ---')
	for (const p of problems.slice(0, VERBOSE ? 40 : 12)) {
		if (p.count)
			console.log(
				`  ${p.theme}/${p.file} [${p.ctx || 'simples'}] contagem direto=${p.count[0]} VE=${p.count[1]}`,
			)
		else {
			console.log(`  ${p.theme}/${p.file} [${p.ctx || 'simples'}] #${p.i}`)
			console.log(
				`    direto: ${p.mine.selector} { ${p.mine.decls
					.map((d) => d.join(': '))
					.join('; ')
					.slice(0, 300)} }`,
			)
			console.log(
				`    VE:     ${p.ref.selector} { ${p.ref.decls
					.map((d) => d.join(': '))
					.join('; ')
					.slice(0, 300)} }`,
			)
		}
	}
}
if (hazardSamples.length) {
	console.log('\n--- amostra de reordenações com efeito ---')
	for (const h of hazardSamples)
		console.log(`  ${h.theme}/${h.file}  ${h.ctx}  props: ${h.shared.join(', ')}`)
}
process.exit(totals.diff || totals.onlyMine || totals.onlyRef || conflicts.size ? 1 : 0)
