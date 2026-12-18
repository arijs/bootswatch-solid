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
 *   out.rules      // { base, themes }: manifesto regra a regra (ver rules.mjs)
 */

import { createNamer, toIdentifier } from './names.mjs'
import { rulesManifest } from './rules.mjs'
import { partition, splitFamilies } from './split.mjs'
import { classNamesOf, declaredVars, keyframeNamesOf, transform } from './transform.mjs'

export { defaultHash, toIdentifier } from './names.mjs'
export { createPurger } from './purge.mjs'
export { emitRules, resolveUsed } from './rules.mjs'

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
	 * Nenhum estilo implícito (padrão): seletor de tag vira classe (`button` →
	 * `el-button`) e todo elemento estilizado carrega ao menos uma classe do pacote.
	 * `false` mantém os seletores de tag do Bootstrap.
	 */
	explicit = true,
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
	// Carimbo genérico. Carimbado: a base é de todos os temas, então o carimbo dela não
	// pode ser a classe do tema. Nativo explícito: marca o elemento que não tem outra
	// classe do pacote (`*`, `[type=button]`…).
	const stampClass = scope === 'stamped' || explicit ? namer.scope(rootName) : null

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

			const common = {
				scope,
				namer,
				varsClass,
				bodyClass,
				classNames,
				keyframeNames,
				explicit,
				stampClass,
			}
			const baseBanner = banner(sources.get(part.reference))
			const emit = (root, { scopeClass, imports = [], top = '', resetVars = null }) => {
				const head = ['@charset "UTF-8";', ...imports, layerOrder]
					.filter(Boolean)
					.join('\n')
				const { css } = transform(`${head}\n${root.toString()}`, {
					...common,
					scopeClass,
					resetVars,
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

			// Manifesto regra a regra. As classes que toda marcação tem não contam.
			const free = [varsClass, stampClass, ...themeClass.values()].filter(Boolean)
			const rules = {
				base: rulesManifest(
					split.order.map((family) => ({
						family,
						css: files.get(manifest.families[family].file),
					})),
					{ free },
				),
				themes: new Map(),
			}

			for (const [theme, root] of part.themes) {
				const { imports } = themeHeader.get(theme)
				const css = emit(root, {
					scopeClass: themeClass.get(theme),
					imports,
					top: theme === part.reference ? baseBanner : banner(sources.get(theme)),
					resetVars: isolate ? known : null,
				})
				files.set(`themes/${theme}.css`, css)
				rules.themes.set(theme, rulesManifest([{ css }], { free }))
				manifest.themes[theme] = { file: `themes/${theme}.css`, bytes: bytes(css), imports }
			}

			const sorted = (map) =>
				Object.fromEntries([...map].sort(([a], [b]) => (a < b ? -1 : 1)))
			const classes = {}
			for (const name of [...new Set([...classNames, ...extraClasses])].sort())
				classes[name] = namer.cls(name)
			// Classes de elemento criadas pela transformação (`el-button`…).
			const elements = {}
			for (const [source, final] of [...namer.maps.class].sort(([a], [b]) =>
				a < b ? -1 : 1,
			))
				if (source.startsWith('el-') && !classNames.has(source))
					elements[source.slice(3)] = final
			const names = {
				scope,
				explicit,
				root: { vars: varsClass, body: bodyClass },
				stamp: stampClass,
				themes: Object.fromEntries(themeClass),
				elements,
				classes,
				vars: sorted(namer.maps.var),
				keyframes: sorted(namer.maps.keyframes),
			}
			return { files, names, manifest, rules, stats: part.stats }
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
 *   `names/<família>.js|.d.ts` (as classes de cada família), `names/elements` e
 *   `names/vars` (as custom properties)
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
	// `stamp` sai sempre (nulo sem carimbo: nativo com `explicit: false`), para um import
	// nomeado valer em qualquer variante.
	fixed.push([
		'stamp',
		names.stamp ?? null,
		'Carimbo genérico: marca o elemento como estilizado pelo pacote. Nulo no modo nativo sem `explicit`.',
		'string | null',
	])
	// Tag → classe de elemento, para quem cria elementos por código (o runtime JS): vazio
	// com `explicit: false`. Os mesmos valores saem um a um (`elButton`).
	fixed.push([
		'elements',
		names.elements,
		'Tag → classe de elemento (`button` → a classe que `<button>` precisa). Vazio sem `explicit`.',
		'Readonly<Record<string, string>>',
	])
	for (const [id] of fixed) claim(`!${id}`, id, { strict: true })
	for (const theme of Object.keys(names.themes))
		claim(`!theme:${theme}`, `${toIdentifier(theme)}Theme`)
	for (const tag of Object.keys(names.elements)) claim(`!el:${tag}`, toIdentifier(`el-${tag}`))
	// Margem negativa: `me--1` e `me-1` dariam o mesmo identificador (`me1`), e o primeiro a
	// chegar ficava com o nome — o `me1` de quem importava era a margem NEGATIVA. O `--` antes
	// de número vira `N` (`meN1`, `lgMsN2`); duas classes com o mesmo identificador é erro.
	const classIds = new Map()
	for (const source of Object.keys(names.classes)) {
		const id = toIdentifier(source.replace(/--(?=\d)/g, '-n'))
		if (classIds.has(id))
			throw new Error(
				`identificador repetido em names.js: ${id} (.${classIds.get(id)} e .${source})`,
			)
		classIds.set(id, source)
		claim(source, id)
	}
	// Custom properties: `--bs-carousel-interval` → `$carouselInterval`. O `$` não sai de
	// `toIdentifier`, então não colide com classe; colisão entre vars é erro.
	for (const source of Object.keys(names.vars))
		claim(`--${source}`, `$${toIdentifier(source.replace(/^--bs-/, ''))}`, { strict: true })

	const module = (entries) => ({
		js: `${entries.map(([id, value]) => `export const ${id} = ${JSON.stringify(value)}`).join('\n')}\n`,
		dts: `${entries.map(([id, , doc, type = 'string']) => `/** ${doc} */\nexport declare const ${id}: ${type}`).join('\n')}\n`,
	})
	const classEntry = (source) => [ids.get(source), names.classes[source], `\`.${source}\``]

	const elementEntries = Object.entries(names.elements).map(([tag, value]) => [
		ids.get(`!el:${tag}`),
		value,
		`Elemento \`<${tag}>\`: as regras que o Bootstrap escreve para a tag.`,
	])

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
		...elementEntries,
		...Object.keys(names.classes).map(classEntry),
		...Object.entries(names.vars).map(([source, name]) => [
			ids.get(`--${source}`),
			name,
			`\`${source}\``,
		]),
	])
	if (elementEntries.length) put('names/elements', elementEntries)
	// As custom properties também num módulo só delas, com os mesmos identificadores.
	put(
		'names/vars',
		Object.entries(names.vars).map(([source, name]) => [
			ids.get(`--${source}`),
			name,
			`\`${source}\``,
		]),
	)
	for (const [family, { classes }] of Object.entries(manifest.families))
		if (classes.length) put(`names/${family}`, classes.map(classEntry))
	return out
}
