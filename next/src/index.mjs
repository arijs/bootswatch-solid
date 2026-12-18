/**
 * Gerador de CSS do Bootswatch 6.
 *
 *   const gen = createGenerator({ scope: 'native' })                    // nomes do Bootstrap
 *   const gen = createGenerator({ scope: 'stamped', classHash: true, varHash: true })
 *   const gen = createGenerator({ scope: 'native', prefix: 'x-', classHash: meuHash })
 *
 *   const out = gen.build({ sources, sourceAt })
 *   out.files      // Map: 'base/all.css', 'base/card.css', 'themes/darkly.css', …
 *   out.names      // { root: { vars, body }, stamp, themes, classes, vars, keyframes }
 *   out.manifest   // famílias, ordem, tamanhos
 *   out.utilities  // manifesto dos utilitários (ver utilities.mjs)
 */

import { createNamer, toIdentifier } from './names.mjs'
import { partition, splitFamilies } from './split.mjs'
import { classNamesOf, declaredVars, keyframeNamesOf, transform } from './transform.mjs'
import { utilitiesManifest } from './utilities.mjs'

export { defaultHash, toIdentifier } from './names.mjs'
export { emitUtilities } from './utilities.mjs'

const ROOT_ONLY = /^(?:\s*(?::root|:host)\s*(?:,|$))+$/
const RESERVED = new Set(['vars', 'body'])
const STAMPED_THEME_ONLY = /\[class\]|\[data-bs-theme[^\]]*\]\s*[\s>+~]/
const banner = (css) => css.match(/^\s*(?:\/\*[\s\S]*?\*\/\s*)+/)?.[0].trim() ?? ''
const layersOf = (root) => [
	...new Set(
		root.nodes.filter((n) => n.type === 'atrule' && n.name === 'layer').map((n) => n.params),
	),
]

/** Tira as at-rules de cabeçalho (`@charset`, `@import`, `@layer a, b;`) e as devolve. */
function takeHeader(root) {
	const out = { imports: [], layerOrder: null }
	for (const node of [...root.nodes]) {
		if (node.type !== 'atrule' || node.nodes) continue
		if (node.name === 'import') out.imports.push(`@import ${node.params};`)
		else if (node.name === 'layer') out.layerOrder = `@layer ${node.params};`
		else if (node.name !== 'charset') continue
		node.remove()
	}
	return out
}

export function createGenerator({
	scope = 'native',
	prefix = '',
	classHash = false,
	varPrefix = 'bs-',
	varHash = false,
	/** Prefixo das classes do próprio pacote: `<rootName>`, `<rootName>-vars`, `<rootName>-<tema>`. */
	rootName = 'bsw',
	/**
	 * Isola temas aninhados: na raiz de cada tema, as custom properties que os
	 * outros temas declaram e ele não voltam a `initial`.
	 */
	isolate = true,
	/**
	 * Classes que nenhum CSS declara mas que precisam de nome final (as que o runtime JS
	 * usa só por JS, como `carousel-item-clone`). Entram em `names.classes`.
	 */
	extraClasses = [],
} = {}) {
	if (scope !== 'native' && scope !== 'stamped')
		throw new Error(`scope deve ser 'native' ou 'stamped' (veio ${JSON.stringify(scope)})`)
	const namer = createNamer({ prefix, classHash, varPrefix, varHash })
	const varsClass = namer.scope(`${rootName}-vars`)
	const bodyClass = namer.scope(`${rootName}-body`)
	// Modo carimbado: a base é de todos os temas, então o carimbo dela é genérico.
	const stampClass = scope === 'stamped' ? namer.scope(rootName) : null

	return {
		scope,
		/**
		 * @param {object} input
		 * @param {Map<string, string>} input.sources  tema → CSS compilado. O primeiro é a
		 *   referência: dele saem a base, a ordem das regras e as famílias.
		 * @param {(position: { line: number, column: number }) => string | null} [input.sourceAt]
		 *   posição no CSS de referência → arquivo Sass de origem (do source map). Sem
		 *   isso a base sai numa família só.
		 */
		build({ sources, sourceAt = () => null }) {
			for (const theme of sources.keys())
				if (RESERVED.has(theme))
					throw new Error(`"${theme}" não pode ser nome de tema (classe reservada)`)
			const themeClass = new Map(
				[...sources.keys()].map((t) => [t, namer.scope(`${rootName}-${t}`)]),
			)

			const part = partition(sources, {
				// No modo carimbado, duas formas só se escrevem sabendo a classe do tema, e
				// por isso ficam nos temas:
				//  - `[class]` ("tem alguma classe"): todo elemento tem os carimbos;
				//  - `[data-bs-theme=dark] x` (modo num ANCESTRAL): com o carimbo genérico
				//    casaria com um ancestral escuro de qualquer tema.
				forceTheme:
					scope === 'stamped'
						? (rule) => STAMPED_THEME_ONLY.test(rule.selector)
						: undefined,
			})
			const header = takeHeader(part.base)
			const themeHeader = new Map()
			for (const [theme, root] of part.themes) themeHeader.set(theme, takeHeader(root))
			const layerOrder =
				header.layerOrder ??
				[...themeHeader.values()].find((h) => h.layerOrder)?.layerOrder ??
				''

			// O que cada pedaço precisa saber do todo.
			const classNames = classNamesOf(part.base)
			const keyframeNames = keyframeNamesOf(part.base)
			for (const root of part.themes.values()) {
				classNamesOf(root, classNames)
				keyframeNamesOf(root, keyframeNames)
			}
			const baseRootVars = new Set()
			part.base.walkRules((rule) => {
				if (ROOT_ONLY.test(rule.selector))
					rule.walkDecls(/^--bs-/, (d) => {
						baseRootVars.add(d.prop)
					})
			})
			const known = new Set()
			for (const css of sources.values())
				for (const v of declaredVars(css)) if (!baseRootVars.has(v)) known.add(v)

			const common = { scope, namer, varsClass, bodyClass, classNames, keyframeNames }
			const baseBanner = banner(sources.get(part.reference))
			const emit = (
				root,
				{ scopeClass, imports = [], top = '', resetVars = null, stamp },
			) => {
				const head = ['@charset "UTF-8";', ...imports, layerOrder]
					.filter(Boolean)
					.join('\n')
				const { css } = transform(`${head}\n${root.toString()}`, {
					...common,
					scopeClass,
					resetVars,
					stampClass: stamp,
				})
				// `@charset` tem de ser a primeira coisa do arquivo.
				return top ? css.replace(/^(@charset [^;]+;)/, `$1\n${top}`) : css
			}
			// A base vale para qualquer tema: o escopo é a classe `vars` (toda raiz de
			// tema tem) ou, carimbada, o carimbo genérico.
			const emitBase = (root) =>
				emit(root, {
					scopeClass: scope === 'native' ? varsClass : stampClass,
					top: baseBanner,
				})

			const split = splitFamilies(part.base, sourceAt)
			const files = new Map()
			const manifest = {
				scope,
				layerOrder,
				order: split.order,
				families: {},
				groups: {},
				themes: {},
			}
			const bytes = (css) => Buffer.byteLength(css)

			files.set('base/all.css', emitBase(part.base))
			let utilities = null
			for (const [family, root] of split.families) {
				const css = emitBase(root)
				const file = `base/${family}.css`
				files.set(file, css)
				manifest.families[family] = {
					file,
					bytes: bytes(css),
					layers: layersOf(root),
					classes: [...classNamesOf(root)].sort(),
				}
				if (family === 'utilities')
					utilities = utilitiesManifest(root, css, (n) => namer.cls(n))
				const parts = split.parts.get(family)
				if (!parts) continue
				manifest.families[family].parts = {}
				for (const [name, partRoot] of parts) {
					const partCss = emitBase(partRoot)
					files.set(`base/${family}/${name}.css`, partCss)
					manifest.families[family].parts[name] = {
						file: `base/${family}/${name}.css`,
						bytes: bytes(partCss),
					}
				}
			}
			// Agregados por pasta (`forms`, `buttons`…), na ordem de origem.
			const groups = new Map()
			for (const family of split.order) {
				const dir = family.includes('/') ? family.split('/')[0] : null
				if (!dir) continue
				if (!groups.has(dir)) groups.set(dir, [])
				groups.get(dir).push(family)
			}
			for (const [group, members] of groups) {
				const css = emitBase(split.select((family) => members.includes(family)))
				files.set(`base/${group}.css`, css)
				manifest.groups[group] = {
					file: `base/${group}.css`,
					bytes: bytes(css),
					families: members,
				}
			}

			for (const [theme, root] of part.themes) {
				const { imports } = themeHeader.get(theme)
				const css = emit(root, {
					scopeClass: themeClass.get(theme),
					imports,
					top: theme === part.reference ? baseBanner : banner(sources.get(theme)),
					resetVars: isolate ? known : null,
					stamp: stampClass,
				})
				files.set(`themes/${theme}.css`, css)
				manifest.themes[theme] = { file: `themes/${theme}.css`, bytes: bytes(css), imports }
			}

			const sorted = (map) =>
				Object.fromEntries([...map].sort(([a], [b]) => (a < b ? -1 : 1)))
			const classes = {}
			for (const name of [...new Set([...classNames, ...extraClasses])].sort())
				classes[name] = namer.cls(name)
			const names = {
				scope,
				root: { vars: varsClass, body: bodyClass },
				stamp: stampClass,
				themes: Object.fromEntries(themeClass),
				classes,
				vars: sorted(namer.maps.var),
				keyframes: sorted(namer.maps.keyframes),
			}
			return { files, names, manifest, utilities, stats: part.stats }
		},
	}
}

/**
 * Palavras reservadas de um módulo ES (código estrito): não valem como nome de
 * `export const`. Uma classe cujo identificador cai aqui ganha `_` no fim
 * (`.switch` → `switch_`), como um identificador repetido.
 */
export const RESERVED_WORDS = new Set(
	(
		'await break case catch class const continue debugger default delete do else enum ' +
		'export extends false finally for function if implements import in instanceof ' +
		'interface let new null package private protected public return static super ' +
		'switch this throw true try typeof var void while with yield arguments eval'
	).split(' '),
)

/**
 * Módulos ES dos nomes: `export const btn = "…"`. Os identificadores são os mesmos
 * em qualquer variante, então trocar de variante é trocar o caminho do import.
 *
 * @returns {Map<string, string>}  caminho → conteúdo: `names.js`, `names.d.ts` (tudo)
 *   e `names/<família>.js|.d.ts` (as classes de cada família)
 */
export function namesModules(names, manifest) {
	// Um identificador por nome, decidido uma vez: vale no índice e nas famílias.
	const ids = new Map()
	const taken = new Set()
	const claim = (key, id, { strict = false } = {}) => {
		let unique = RESERVED_WORDS.has(id) ? `${id}_` : id
		if (strict && taken.has(unique))
			throw new Error(`identificador repetido em names.js: ${unique} (${key})`)
		while (taken.has(unique)) unique += '_'
		taken.add(unique)
		ids.set(key, unique)
	}
	const fixed = [
		[
			'scope',
			names.scope,
			'Modo de escopo do CSS: `native` (`@scope`) ou `stamped` (classe do tema em cada elemento).',
			"'native' | 'stamped'",
		],
		[
			'themeClasses',
			Object.values(names.themes),
			'Classes de todos os temas gerados.',
			'readonly string[]',
		],
		[
			'vars',
			names.root.vars,
			'Custom properties do tema; vai na raiz de cada tema, junto da classe do tema.',
		],
		[
			'body',
			names.root.body,
			'Estilos de `html`/`body` (fundo, cor, tipografia); opcional na raiz do tema.',
		],
	]
	// `stamp` sai sempre (nulo no modo nativo), para um import nomeado valer nas duas.
	fixed.push([
		'stamp',
		names.stamp ?? null,
		'Carimbo genérico do modo carimbado: todo elemento estilizado leva, junto da classe do tema. Nulo no modo nativo.',
		'string | null',
	])
	for (const [id] of fixed) claim(`!${id}`, id, { strict: true })
	for (const theme of Object.keys(names.themes))
		claim(`!theme:${theme}`, `${toIdentifier(theme)}Theme`)
	for (const source of Object.keys(names.classes)) claim(source, toIdentifier(source))
	// Custom properties: `--bs-carousel-interval` → `$carouselInterval`. O `$` não sai de
	// `toIdentifier`, então não colide com classe; colisão entre vars é erro.
	for (const source of Object.keys(names.vars))
		claim(`--${source}`, `$${toIdentifier(source.replace(/^--bs-/, ''))}`, { strict: true })

	const module = (entries) => ({
		js: `${entries.map(([id, value]) => `export const ${id} = ${JSON.stringify(value)}`).join('\n')}\n`,
		dts: `${entries.map(([id, , doc, type = 'string']) => `/** ${doc} */\nexport declare const ${id}: ${type}`).join('\n')}\n`,
	})
	const classEntry = (source) => [ids.get(source), names.classes[source], `\`.${source}\``]

	const out = new Map()
	const put = (path, entries) => {
		const { js, dts } = module(entries)
		out.set(`${path}.js`, js)
		out.set(`${path}.d.ts`, dts)
	}
	put('names', [
		...fixed,
		...Object.entries(names.themes).map(([theme, cls]) => [
			ids.get(`!theme:${theme}`),
			cls,
			`Classe do tema "${theme}".`,
		]),
		...Object.keys(names.classes).map(classEntry),
		...Object.entries(names.vars).map(([source, name]) => [
			ids.get(`--${source}`),
			name,
			`\`${source}\``,
		]),
	])
	for (const [family, { classes }] of Object.entries(manifest.families))
		if (classes.length) put(`names/${family}`, classes.map(classEntry))
	return out
}
