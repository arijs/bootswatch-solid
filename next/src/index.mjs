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
 * Módulo ES dos nomes: `export const btn = "…"`. Os identificadores são os mesmos
 * em qualquer variante, então trocar de variante é trocar o caminho do import.
 */
export function namesModule(names) {
	const used = new Map()
	const lines = []
	const types = []
	const add = (id, value, doc) => {
		let unique = id
		while (used.has(unique)) unique += '_'
		used.set(unique, value)
		lines.push(`export const ${unique} = ${JSON.stringify(value)}`)
		types.push(`/** ${doc} */\nexport declare const ${unique}: string`)
	}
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
	return { js: `${lines.join('\n')}\n`, dts: `${types.join('\n')}\n` }
}
