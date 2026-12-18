#!/usr/bin/env node
/**
 * Gera o CSS pré-compilado das duas variantes padrão:
 *
 *   dist/scope/    `@scope`, nomes do Bootstrap
 *   dist/hashed/   classes carimbadas, classes e variáveis com hash
 *
 * Em cada uma:
 *
 *   base/all.css               o que é igual em todos os temas
 *   base/<família>.css         a base, por parcial Sass (`card`, `forms/check`…)
 *   base/<grupo>.css           agregados por pasta (`forms`, `buttons`…)
 *   base/utilities/<bp>.css    utilitários e grid também por breakpoint
 *   themes/<tema>.css          só o que o tema tem de próprio
 *   names.{json,js,d.ts}       todos os nomes;  names/<família>.{js,d.ts}
 *   manifest.json              famílias, ordem de carga, tamanhos
 *   rules/base.json            cada regra da base e as classes de que precisa
 *   rules/themes/<tema>.json   o mesmo, para o que é próprio do tema
 *
 *   node bin/build.mjs [--theme=darkly,flatly] [--out=dist]
 *
 * Com alguma opção do gerador, faz UM build com as suas regras, direto em `--out`:
 *
 *   npx bootswatch-scoped --out=src/bsw --scope=stamped --prefix=x- --class-hash --var-hash
 *
 *   --scope=native|stamped   --prefix=<p>   --class-hash   --var-hash
 *   --var-prefix=<p>   --root-name=<n>   --no-explicit   --no-isolate
 *
 * (Função de hash própria só pela API: `createGenerator({ classHash: fn })`.)
 * Os CSS de origem vêm de `bootstrap` e `bootswatch` instalados no seu projeto.
 */

import { existsSync, realpathSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import { SourceMapConsumer } from 'source-map-js'

import { createGenerator, namesModules } from '../src/index.mjs'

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

/** Pasta de um pacote: primeiro no projeto de quem chama, depois junto deste pacote. */
function packageDir(name) {
	// À mão, subindo pelos `node_modules`: o `exports` do pacote pode não expor o
	// `package.json`, e aí `require.resolve` não acha.
	for (const from of [process.cwd(), HERE])
		for (let dir = from; ; dir = path.dirname(dir)) {
			const candidate = path.join(dir, 'node_modules', name)
			if (existsSync(path.join(candidate, 'package.json'))) return candidate
			if (dir === path.dirname(dir)) break
		}
	throw new Error(`"${name}" não está instalado: npm install ${name}@6.0.0-alpha.2`)
}
const lazy = (make) => {
	let value
	return () => (value ??= make())
}
const bootstrapCss = lazy(() => path.join(packageDir('bootstrap'), 'dist', 'css', 'bootstrap.css'))
const bootswatchDist = lazy(() => path.join(packageDir('bootswatch'), 'dist'))

/** `bootstrap` (o tema padrão) + os temas do Bootswatch. */
export async function listThemes() {
	const themes = (await readdir(bootswatchDist(), { withFileTypes: true }))
		.filter((e) => e.isDirectory())
		.map((e) => e.name)
	return ['bootstrap', ...themes.sort()]
}

export function themeCssPath(theme) {
	return theme === 'bootstrap'
		? bootstrapCss()
		: path.join(bootswatchDist(), theme, 'bootstrap.css')
}

/** tema → CSS; `bootstrap` primeiro (é a referência da base). */
export async function loadSources(themes) {
	const sources = new Map()
	const ordered = themes.includes('bootstrap')
		? ['bootstrap', ...themes.filter((t) => t !== 'bootstrap')]
		: themes
	for (const theme of ordered) sources.set(theme, await readFile(themeCssPath(theme), 'utf8'))
	return sources
}

/**
 * Posição no `bootstrap.css` → parcial Sass de origem, pelo source map que vem no
 * pacote do Bootstrap. Só vale quando a referência é o tema `bootstrap`.
 */
export async function sourceLocator(sources) {
	if (sources.keys().next().value !== 'bootstrap') return undefined
	const map = new SourceMapConsumer(
		JSON.parse(await readFile(`${themeCssPath('bootstrap')}.map`, 'utf8')),
	)
	return (position) => map.originalPositionFor(position).source
}

async function main() {
	const args = process.argv.slice(2)
	const arg = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
	const themes = arg('theme')?.split(',') ?? (await listThemes())
	const has = (k) => args.includes(`--${k}`)
	// Alguma opção do gerador: um build só, com essas regras, direto em `--out`.
	const custom =
		['scope', 'prefix', 'var-prefix', 'root-name'].some((k) => arg(k) !== undefined) ||
		['class-hash', 'var-hash', 'no-explicit', 'no-isolate'].some(has)
	const variants = custom
		? {
				'': {
					scope: arg('scope') ?? 'native',
					prefix: arg('prefix') ?? '',
					classHash: has('class-hash'),
					varHash: has('var-hash'),
					...(arg('var-prefix') !== undefined && { varPrefix: arg('var-prefix') }),
					...(arg('root-name') !== undefined && { rootName: arg('root-name') }),
					explicit: !has('no-explicit'),
					isolate: !has('no-isolate'),
				},
			}
		: VARIANTS
	if (custom && !arg('out'))
		throw new Error('um build com opções próprias precisa de --out=<pasta>')
	// `--out` é relativo a quem chama; sem ele, o `dist/` do pacote.
	const out = arg('out') ? path.resolve(arg('out')) : path.resolve(HERE, '..', 'dist')
	await rm(out, { recursive: true, force: true })

	const sources = await loadSources(themes)
	const sourceAt = await sourceLocator(sources)
	const srcBytes = [...sources.values()].reduce((n, s) => n + Buffer.byteLength(s), 0)
	const mb = (n) => (n / 1048576).toFixed(2)
	const kb = (n) => (n / 1024).toFixed(1)

	for (const [variant, options] of Object.entries(variants)) {
		const t0 = performance.now()
		const built = createGenerator({ ...options, extraClasses: RUNTIME_CLASSES }).build({
			sources,
			sourceAt,
		})
		const dir = path.join(out, variant)
		const write = async (file, content) => {
			const target = path.join(dir, file)
			await mkdir(path.dirname(target), { recursive: true })
			await writeFile(target, content)
		}
		let total = 0
		for (const [file, css] of built.files) {
			total += Buffer.byteLength(css)
			await write(file, css)
		}
		for (const [file, content] of namesModules(built.names, built.manifest))
			await write(file, content)
		await write('names.json', `${JSON.stringify(built.names, null, '\t')}\n`)
		await write('manifest.json', `${JSON.stringify(built.manifest, null, '\t')}\n`)
		await write('rules/base.json', `${JSON.stringify(built.rules.base)}\n`)
		for (const [theme, rules] of built.rules.themes)
			await write(`rules/themes/${theme}.json`, `${JSON.stringify(rules)}\n`)

		const base = Buffer.byteLength(built.files.get('base/all.css'))
		const themeBytes = Object.values(built.manifest.themes).map((t) => t.bytes)
		const mean = themeBytes.reduce((a, b) => a + b, 0) / themeBytes.length
		console.log(
			`${(variant || 'build').padEnd(7)} ${sources.size} temas  base ${kb(base)} KB  tema ${kb(mean)} KB (média)  ` +
				`base + temas ${mb(base + mean * themeBytes.length)} MB (fonte ${mb(srcBytes)} MB)  ` +
				`${Object.keys(built.manifest.families).length} famílias  ${built.files.size} arquivos, ${mb(total)} MB  ` +
				`${((performance.now() - t0) / 1000).toFixed(1)} s`,
		)
	}
}

// `realpath`: pelo `npx` o caminho chamado é um link em `node_modules/.bin`.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
	main().catch((e) => {
		console.error(e)
		process.exit(1)
	})
}
