/**
 * Gerador de CSS do Bootswatch 6.
 *
 *   const gen = createGenerator({ scope: 'native' })                    // nomes do Bootstrap
 *   const gen = createGenerator({ scope: 'stamped', classHash: true, varHash: true })
 *   const gen = createGenerator({ scope: 'native', prefix: 'x-', classHash: meuHash })
 *
 *   const { css, scopeClass } = gen.theme('darkly', cssDoTema)
 *   gen.names()  // { root: { vars, body }, themes, classes, vars, keyframes } — vale para todos os temas gerados
 */

import { createNamer, toIdentifier } from './names.mjs'
import { declaredVars, transform } from './transform.mjs'

export { defaultHash, toIdentifier } from './names.mjs'

export function createGenerator({
	scope = 'native',
	prefix = '',
	classHash = false,
	varPrefix = 'bs-',
	varHash = false,
	/** Classe da raiz de qualquer tema; a de cada tema é `<rootName>-<tema>`. */
	rootName = 'bsw',
	/**
	 * Isola temas aninhados: na raiz de cada tema, as custom properties que os
	 * outros temas declaram (ver `scan`) e ele não voltam a `initial`.
	 */
	isolate = true,
	/**
	 * Classes que não aparecem no CSS mas precisam de nome final, porque o JS as usa
	 * (ex.: as do runtime do Bootstrap que só servem de gancho). Passam pelo mesmo
	 * prefixo/hash e entram em `names()`.
	 */
	extraClasses = [],
} = {}) {
	const namer = createNamer({ prefix, classHash, varPrefix, varHash })
	const varsClass = namer.scope(`${rootName}-vars`)
	const bodyClass = namer.scope(`${rootName}-body`)
	const themes = {}
	const known = new Set()

	return {
		scope,
		/**
		 * Registra as custom properties de um tema. Chame para TODOS os temas que
		 * podem conviver na página antes de gerar o primeiro; `theme()` só enxerga
		 * os que já passaram por aqui.
		 */
		scan(css) {
			for (const v of declaredVars(css)) known.add(v)
			return this
		},
		theme(theme, css) {
			this.scan(css)
			if (theme === 'vars' || theme === 'body')
				throw new Error(`"${theme}" não pode ser nome de tema (classe reservada)`)
			const scopeClass = namer.scope(`${rootName}-${theme}`)
			themes[theme] = scopeClass
			const out = transform(css, {
				scope,
				namer,
				scopeClass,
				varsClass,
				bodyClass,
				resetVars: isolate ? known : null,
			})
			return { ...out, scopeClass, varsClass, bodyClass }
		},
		names() {
			for (const name of extraClasses) namer.cls(name)
			const obj = (map) => Object.fromEntries([...map].sort(([a], [b]) => (a < b ? -1 : 1)))
			const classes = obj(namer.maps.class)
			delete classes[`${rootName}-vars`]
			delete classes[`${rootName}-body`]
			for (const theme of Object.keys(themes)) delete classes[`${rootName}-${theme}`]
			return {
				scope,
				root: { vars: varsClass, body: bodyClass },
				themes: { ...themes },
				classes,
				vars: obj(namer.maps.var),
				keyframes: obj(namer.maps.keyframes),
			}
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
 * Módulo ES dos nomes: `export const btn = "…"`. Os identificadores são os mesmos
 * em qualquer variante, então trocar de variante é trocar o caminho do import.
 */
export function namesModule(names) {
	const used = new Map()
	const lines = []
	const types = []
	const add = (id, value, doc, { strict = false, type = 'string' } = {}) => {
		let unique = RESERVED_WORDS.has(id) ? `${id}_` : id
		if (strict && used.has(unique))
			throw new Error(`identificador repetido em names.js: ${unique} (${doc})`)
		while (used.has(unique)) unique += '_'
		used.set(unique, value)
		lines.push(`export const ${unique} = ${JSON.stringify(value)}`)
		types.push(`/** ${doc} */\nexport declare const ${unique}: ${type}`)
	}
	add(
		'scope',
		names.scope,
		'Modo de escopo do CSS: `native` (`@scope`) ou `stamped` (classe do tema em cada elemento).',
		{ strict: true, type: "'native' | 'stamped'" },
	)
	add('themeClasses', Object.values(names.themes), 'Classes de todos os temas gerados.', {
		strict: true,
		type: 'readonly string[]',
	})
	add(
		'vars',
		names.root.vars,
		'Custom properties do tema; vai na raiz de cada tema, junto da classe do tema.',
	)
	add(
		'body',
		names.root.body,
		'Estilos de `html`/`body` (fundo, cor, tipografia); opcional na raiz do tema.',
	)
	for (const [theme, cls] of Object.entries(names.themes))
		add(`${toIdentifier(theme)}Theme`, cls, `Classe do tema "${theme}".`)
	for (const [source, cls] of Object.entries(names.classes))
		add(toIdentifier(source), cls, `\`.${source}\``)
	// Custom properties: `--bs-carousel-interval` → `$carouselInterval`. O `$` não sai de
	// `toIdentifier`, então não colide com classe; colisão entre vars é erro.
	for (const [source, name] of Object.entries(names.vars))
		add(`$${toIdentifier(source.replace(/^--bs-/, ''))}`, name, `\`${source}\``, {
			strict: true,
		})
	return { js: `${lines.join('\n')}\n`, dts: `${types.join('\n')}\n` }
}
