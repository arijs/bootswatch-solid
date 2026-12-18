#!/usr/bin/env node
/**
 * Confere o manifesto dos utilitários (`dist/<variante>/utilities.json`):
 *
 *   - emitir TODAS as classes reproduz `base/utilities.css` regra por regra;
 *   - emitir um punhado gera só as regras delas, no contexto certo;
 *   - classe desconhecida é devolvida em `unknown`, não ignorada em silêncio.
 *
 *   node bin/build.mjs && node test/utilities.mjs
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'

import { emitUtilities } from '../src/index.mjs'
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
		.filter((n) => n.type === 'rule' || n.nodes)
		.map((n) => `${chain(n)} | ${squash(n.toString())}`)

let failed = 0
const check = (label, ok, detail = '') => {
	if (!ok) failed++
	console.log(`${ok ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

for (const variant of ['scope', 'hashed']) {
	const manifest = JSON.parse(await readFile(path.join(DIST, variant, 'utilities.json'), 'utf8'))
	const full = await readFile(path.join(DIST, variant, 'base', 'utilities.css'), 'utf8')
	const all = Object.keys(manifest.classes)

	const everything = emitUtilities(manifest, all)
	const a = rulesOf(full)
	const b = rulesOf(everything.css)
	const same = a.length === b.length && a.every((r, i) => r === b[i])
	check(
		`${variant}: todas as ${all.length} classes = base/utilities.css`,
		same,
		`${a.length} × ${b.length} regras`,
	)

	const used = ['p-3', 'md:d-flex', 'fg-primary', 'hover:link-10']
	const some = emitUtilities(manifest, used)
	const kb = (s) => `${(Buffer.byteLength(s) / 1024).toFixed(1)} KB`
	const finals = used.map((u) => manifest.classes[u]?.name)
	const escaped = (name) => name.replace(/[^\w-]/g, '\\$&')
	check(
		`${variant}: ${used.length} classes → ${some.rules} regras, ${kb(some.css)} (inteiro: ${kb(full)})`,
		some.unknown.length === 0 && finals.every((f) => f && some.css.includes(`.${escaped(f)}`)),
	)
	check(
		`${variant}: variante responsiva sai dentro do @media`,
		rulesOf(some.css).some(
			(r) =>
				r.includes('@media (width >= 768px)') &&
				r.includes(escaped(manifest.classes['md:d-flex'].name)),
		),
	)
	// Pelo nome final também (é o que o código do consumidor importa).
	const byFinal = emitUtilities(manifest, finals)
	check(`${variant}: mesma saída pelo nome final`, byFinal.css === some.css)
	check(
		`${variant}: classe desconhecida é reportada`,
		emitUtilities(manifest, ['nao-existe']).unknown.length === 1,
	)
}
process.exit(failed ? 1 : 0)
