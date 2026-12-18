#!/usr/bin/env node
/**
 * Confere o manifesto regra a regra (`dist/<variante>/rules/`):
 *
 *   - emitir com TODAS as classes reproduz cada arquivo, regra por regra;
 *   - emitir um punhado gera só as regras delas, no contexto certo;
 *   - nome desconhecido é devolvido em `unknown`, não ignorado em silêncio.
 *
 * Que o CSS enxuto estiliza igual ao inteiro quem confere é o `verify.mjs`.
 *
 *   node bin/build.mjs && node test/rules.mjs
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'

import { emitRules, resolveUsed } from '../src/index.mjs'
import { leavesOf } from '../src/split.mjs'

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const squash = (s) => s.replace(/\s+/g, ' ').trim()
const chain = (node) => {
	const out = []
	for (let p = node.parent; p && p.type !== 'root'; p = p.parent)
		out.unshift(squash(`@${p.name} ${p.params}`))
	return out.join(' > ')
}
const rulesOf = (css) =>
	leavesOf(postcss.parse(css))
		.filter((n) => n.type === 'rule' || n.nodes || n.name === 'property')
		.map((n) => `${chain(n)} | ${squash(n.toString())}`)
const sameRules = (a, b) => a.length === b.length && a.every((r, i) => r === b[i])
const kb = (s) => `${(Buffer.byteLength(s) / 1024).toFixed(1)} KB`

let failed = 0
const check = (label, ok, detail = '') => {
	if (!ok) failed++
	console.log(`${ok ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

for (const variant of ['scope', 'hashed']) {
	const dir = path.join(DIST, variant)
	const read = (file) => readFile(path.join(dir, file), 'utf8')
	const json = async (file) => JSON.parse(await read(file))
	const names = await json('names.json')
	const manifest = await json('manifest.json')
	const base = await json('rules/base.json')

	let rules = 0
	const wrong = []
	for (const family of manifest.order) {
		const want = rulesOf(await read(manifest.families[family].file))
		const got = rulesOf(emitRules(base, base.names, { families: [family] }).css)
		rules += want.length
		if (!sameRules(want, got)) wrong.push(`${family} (${want.length} × ${got.length})`)
	}
	check(
		`${variant}: todas as classes = cada uma das ${manifest.order.length} famílias da base`,
		wrong.length === 0,
		wrong.length ? wrong.join(', ') : `${rules} regras`,
	)

	const wrongThemes = []
	for (const [theme, { file }] of Object.entries(manifest.themes)) {
		const rulesFile = await json(`rules/themes/${theme}.json`)
		const want = rulesOf(await read(file))
		const got = rulesOf(emitRules(rulesFile, rulesFile.names).css)
		if (!sameRules(want, got)) wrongThemes.push(`${theme} (${want.length} × ${got.length})`)
	}
	check(
		`${variant}: todas as classes = cada um dos ${Object.keys(manifest.themes).length} temas`,
		wrongThemes.length === 0,
		wrongThemes.join(', '),
	)

	const list = ['btn', 'btn-solid', 'theme-primary', 'el-button', 'p-3', 'md:d-flex', 'body']
	const { used, unknown } = resolveUsed(names, list)
	const full = await read('base/all.css')
	const some = emitRules(base, used)
	const escaped = (name) => name.replace(/[^\w-]/g, '\\$&')
	const has = (css, source) => css.includes(`.${escaped(names.classes[source])}`)
	check(
		`${variant}: ${list.length} nomes → ${some.rules} de ${some.total} regras, ${kb(some.css)} (inteiro: ${kb(full)})`,
		unknown.length === 0 && has(some.css, 'btn') && has(some.css, 'p-3'),
		unknown.join(', '),
	)
	check(
		`${variant}: o que não foi usado fica de fora`,
		!has(some.css, 'card') && !has(some.css, 'p-4') && !has(some.css, 'accordion'),
	)
	check(
		`${variant}: variante responsiva sai dentro do @media`,
		rulesOf(some.css).some(
			(r) =>
				r.includes('@media (width >= 768px)') &&
				r.includes(escaped(names.classes['md:d-flex'])),
		),
	)
	const none = emitRules(base, [])
	console.log(
		`  ${variant}: sem classe nenhuma sobram ${none.rules} regras, ${kb(none.css)} (variáveis, @font-face…)`,
	)
	const byFinal = resolveUsed(names, [...used])
	check(`${variant}: mesma saída pelo nome final`, emitRules(base, byFinal.used).css === some.css)
	check(
		`${variant}: nome desconhecido é reportado`,
		resolveUsed(names, ['nao-existe']).unknown.length === 1,
	)
	const utilities = emitRules(base, used, { families: ['utilities'] })
	check(
		`${variant}: só a família utilities → ${utilities.rules} regras, ${kb(utilities.css)}`,
		has(utilities.css, 'p-3') && !has(utilities.css, 'btn'),
	)
}
process.exit(failed ? 1 : 0)
