/**
 * Enxuga CSS já empacotado (junto com CSS do app, minificado ou não): tira as regras
 * do pacote que as classes usadas não podem ativar. É o que o plugin de build chama;
 * quem gera o próprio CSS pode usar o manifesto (`emitRules`), que não reanalisa nada.
 *
 *   const purger = createPurger(names)            // o `names.json` da variante
 *   const used = purger.scan([codigoJs, html])    // nomes finais que aparecem no código
 *   const [css] = purger.purge([cssDoBundle], used)
 *
 * Só as classes do pacote contam como exigência: uma regra do app, ou um seletor
 * que mistura classe do pacote com classe de fora em `:is()`, fica como está.
 */

import postcss from 'postcss'
import selectorParser from 'postcss-selector-parser'
import { clausesOf } from './rules.mjs'

const parseSelectors = selectorParser()
const isKeyframes = (node) => node.type === 'atrule' && /keyframes$/.test(node.name)
// Tudo o que pode fazer parte de um nome de classe (`md:p-3`, `w-1/2`, `p-2.5`).
const TOKEN = /[\w:./%-]+/g

/**
 * @param {object} names  o objeto `names` do build (ou o `names.json`)
 * @param {object} [options]
 * @param {Iterable<string>} [options.safelist]  classes montadas em tempo de execução,
 *   pelo nome de origem ou final: ficam sempre
 */
export function createPurger(names, { safelist = [] } = {}) {
	const free = new Set([names.root.vars, names.stamp, ...Object.values(names.themes)])
	const known = new Set([
		...Object.values(names.classes),
		...Object.values(names.elements),
		names.root.body,
	])
	const always = new Set()
	for (const name of safelist) {
		if (name in names.classes) always.add(names.classes[name])
		else if (name.startsWith('el-') && name.slice(3) in names.elements)
			always.add(names.elements[name.slice(3)])
		else if (known.has(name)) always.add(name)
		else throw new Error(`safelist: "${name}" não é classe do pacote`)
	}
	const keyframes = new Set(Object.values(names.keyframes))
	const vars = new Set(Object.values(names.vars))

	return {
		/** Nomes finais do pacote que aparecem nos textos (JS, HTML). */
		scan(texts) {
			const used = new Set(always)
			for (const text of texts)
				for (const [token] of text.matchAll(TOKEN)) {
					if (known.has(token)) used.add(token)
					// `"a.b"` num texto pode ser a classe `a.b` ou as classes `a` e `b`.
					else if (token.includes('.'))
						for (const part of token.split('.')) if (known.has(part)) used.add(part)
				}
			return used
		},

		/**
		 * @param {string[]} sheets  os CSS do bundle
		 * @param {Set<string>} used  de `scan`
		 * @param {object} [options]
		 * @param {string} [options.references]  texto de fora que pode citar `@keyframes`
		 *   e custom properties (o JS do bundle)
		 * @returns {string[]}  os mesmos CSS, enxutos, na mesma ordem
		 */
		purge(sheets, used, { references = '' } = {}) {
			const holds = (any) => any.some((name) => used.has(name))
			const canMatch = (selector) =>
				clausesOf(selector)
					// Cláusula com classe de fora do pacote (ou que toda marcação tem) não exige nada.
					.filter((any) => any.every((name) => known.has(name) && !free.has(name)))
					.every(holds)

			const roots = sheets.map((css) => postcss.parse(css))
			const late = []
			for (const root of roots) {
				root.walk((node) => {
					if (node.type === 'atrule') {
						const name = node.params.trim()
						if (
							isKeyframes(node)
								? keyframes.has(name)
								: node.name === 'property' && vars.has(name)
						)
							late.push({ node, name })
						return
					}
					if (node.type !== 'rule' || isKeyframes(node.parent)) return
					// Sem classe do pacote no texto: nem analisa.
					if (!node.selector.includes('.') && !node.selector.includes('[class')) return
					const ast = parseSelectors.astSync(node.selector)
					const total = ast.nodes.length
					for (const selector of [...ast.nodes])
						if (!canMatch(selector)) selector.remove()
					if (ast.nodes.length === 0) node.remove()
					else if (ast.nodes.length < total) node.selector = ast.toString().trim()
				})
			}
			// `@keyframes`/`@property` do pacote: só os que alguma regra que ficou cita.
			let text = references
			for (const root of roots)
				root.walkRules((rule) => {
					if (!isKeyframes(rule.parent)) text += `\n${rule.toString()}`
				})
			for (const { node, name } of late) if (!text.includes(name)) node.remove()
			// At-rules que ficaram vazias (`@media`, `@layer x { }`) saem também.
			for (const root of roots)
				root.walkAtRules((at) => {
					for (let node = at; node?.type === 'atrule' && node.nodes?.length === 0; ) {
						const parent = node.parent
						node.remove()
						node = parent
					}
				})
			return roots.map((root) => root.toString())
		},
	}
}
