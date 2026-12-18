#!/usr/bin/env node
/**
 * Gera o CSS pré-compilado das duas variantes padrão:
 *
 *   dist/scope/<tema>.css    `@scope`, nomes do Bootstrap
 *   dist/hashed/<tema>.css   classes carimbadas, classes e variáveis com hash
 *   dist/<variante>/names.{json,js,d.ts}
 *
 *   node bin/build.mjs [--theme=darkly,flatly] [--out=dist]
 */

import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import { createGenerator, namesModule } from '../src/index.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))

export const VARIANTS = {
	scope: { scope: 'native' },
	hashed: { scope: 'stamped', classHash: true, varHash: true, varPrefix: '' },
}

/**
 * Classes que o runtime JS do Bootstrap 6 usa e que nenhum CSS declara (ganchos de
 * estado e marcação do usuário). Precisam de nome final para o runtime funcionar com
 * prefixo/hash. A lista sai do transformador do runtime
 * (`arijs/bootstrap`, `bootstrap-runtime/gen/js-only-classes.json`), que confere que ela
 * está completa.
 */
export const RUNTIME_CLASSES = [
	'carousel-item-clone',
	'is-fixed',
	'nav-overflow-keep',
	'nav-overflow-menu',
	'nav-overflow-text',
	'nav-overflow-toggle',
	'pointer-event',
]

const MODULES = path.resolve(HERE, '..', 'node_modules')
const BOOTSWATCH_DIST = path.join(MODULES, 'bootswatch', 'dist')

/** `bootstrap` (o tema padrão) + os temas do Bootswatch. */
export async function listThemes() {
	const themes = (await readdir(BOOTSWATCH_DIST, { withFileTypes: true }))
		.filter((e) => e.isDirectory())
		.map((e) => e.name)
	return ['bootstrap', ...themes.sort()]
}

export function themeCssPath(theme) {
	return theme === 'bootstrap'
		? path.join(MODULES, 'bootstrap', 'dist', 'css', 'bootstrap.css')
		: path.join(BOOTSWATCH_DIST, theme, 'bootstrap.css')
}

async function main() {
	const args = process.argv.slice(2)
	const arg = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
	const themes = arg('theme')?.split(',') ?? (await listThemes())
	const out = path.resolve(HERE, '..', arg('out') ?? 'dist')
	await rm(out, { recursive: true, force: true })

	const sources = new Map()
	for (const theme of themes) sources.set(theme, await readFile(themeCssPath(theme), 'utf8'))

	for (const [variant, options] of Object.entries(VARIANTS)) {
		const t0 = performance.now()
		const gen = createGenerator({ ...options, extraClasses: RUNTIME_CLASSES })
		for (const css of sources.values()) gen.scan(css)
		const dir = path.join(out, variant)
		await mkdir(dir, { recursive: true })
		let bytes = 0
		for (const [theme, css] of sources) {
			const result = gen.theme(theme, css)
			bytes += Buffer.byteLength(result.css)
			await writeFile(path.join(dir, `${theme}.css`), result.css)
		}
		const names = gen.names()
		const mod = namesModule(names)
		await writeFile(path.join(dir, 'names.json'), `${JSON.stringify(names, null, '\t')}\n`)
		await writeFile(path.join(dir, 'names.js'), mod.js)
		await writeFile(path.join(dir, 'names.d.ts'), mod.dts)
		const srcBytes = [...sources.values()].reduce((n, s) => n + Buffer.byteLength(s), 0)
		console.log(
			`${variant.padEnd(7)} ${themes.length} temas  ${(bytes / 1048576).toFixed(2)} MB (fonte ${(srcBytes / 1048576).toFixed(2)} MB)  ` +
				`${Object.keys(names.classes).length} classes  ${Object.keys(names.vars).length} vars  ` +
				`${((performance.now() - t0) / 1000).toFixed(1)} s`,
		)
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	main().catch((e) => {
		console.error(e)
		process.exit(1)
	})
}
