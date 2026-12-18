#!/usr/bin/env node
/**
 * Confere onde o carimbo é exigido (variante `hashed`, `dist/hashed/base/all.css`):
 *
 *   - o composto sem classe nem tag ligado por `>`/`+`/`~` a um elemento já preso NÃO
 *     leva carimbo: `.table > :not(caption) > * > *` pinta `<td>` sem classe;
 *   - a tag continua virando classe de elemento (`tr` → `el-tr`) e levando o carimbo;
 *   - o composto que cita classe (`:is(.table-responsive, …)`) continua carimbado;
 *   - com o combinador descendente (espaço) o carimbo continua.
 *
 *   node bin/build.mjs && node test/stamp.mjs
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'hashed')
const names = JSON.parse(await readFile(path.join(DIST, 'names.json'), 'utf8'))
const css = await readFile(path.join(DIST, 'base', 'all.css'), 'utf8')

// De volta aos nomes de origem: `§` = carimbo, `<tr>` = classe de elemento.
const back = new Map()
for (const [source, hashed] of Object.entries(names.classes)) back.set(hashed, `.${source}`)
for (const [tag, hashed] of Object.entries(names.elements)) back.set(hashed, `<${tag}>`)
const readable = (selector) =>
	selector
		.replace(/\s+/g, ' ')
		.replaceAll(`:where(.${names.stamp})`, '§')
		.replace(/:where\(\.([\w-]+)\):not\(_\)/g, (_, c) => back.get(c) ?? `.${c}`)
		.replace(/\.([\w-]+)/g, (m, c) => back.get(c) ?? m)

const selectors = new Set()
postcss.parse(css).walkRules((rule) => {
	for (const selector of rule.selectors) selectors.add(readable(selector))
})

const EXPECTED = [
	'.table§ > :not(<caption>) > * > *',
	'.table-sm§ > :not(<caption>) > * > *',
	'.row§ > *',
	'.card-body§ > *',
	'.table-striped§ > <tbody>§ > <tr>:nth-of-type(odd)§ > *',
	'.table-hover§ > <tbody>§ > <tr>:hover§ > *',
	'.form-field:has(> .check, > .radio, > .switch)§ > :not(.check, .radio, .switch)',
]
let failed = 0
const check = (ok, label) => {
	console.log(`${ok ? '✔' : '✖'} ${label}`)
	if (!ok) failed++
}
for (const selector of EXPECTED) check(selectors.has(selector), selector)

// Quem cita classe depois de `>` continua carimbado.
const named = [...selectors].filter((s) => /> \.btn-check§/.test(s) || /> \.table§/.test(s))
check(named.length > 0, `classe depois de ">" leva carimbo (${named.length} seletores)`)
// Descendente (espaço): o `*` continua com carimbo.
check(
	[...selectors].some((s) => /[^>+~] \*§/.test(s)),
	'existe "*" descendente carimbado',
)

if (failed) {
	console.error(`\n${failed} falha(s)`)
	process.exit(1)
}
