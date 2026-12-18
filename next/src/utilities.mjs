/**
 * Manifesto dos utilitários: cada regra com as classes que a ativam, para emitir
 * só o que o código usa.
 *
 *   const css = emitUtilities(manifest, ['p-3', 'md:d-flex'])
 */

import postcss from 'postcss'
import { leavesOf } from './split.mjs'
import { classNamesOf } from './transform.mjs'

const chainOf = (node) => {
	const chain = []
	for (let p = node.parent; p && p.type !== 'root'; p = p.parent)
		chain.unshift(`@${p.name} ${p.params}`.trim())
	return chain
}

/**
 * @param {import('postcss').Root} source  família `utilities`, com os nomes de origem
 * @param {string} css  a mesma família já transformada (mesmas regras, mesma ordem)
 * @param {(name: string) => string} finalName  classe de origem → nome final
 */
export function utilitiesManifest(source, css, finalName) {
	const before = leavesOf(source)
	const root = postcss.parse(css)
	const after = leavesOf(root).filter(
		(n) => !(n.type === 'atrule' && !n.nodes && n.name !== 'property'),
	)
	const sourceLeaves = before.filter(
		(n) => !(n.type === 'atrule' && !n.nodes && n.name !== 'property'),
	)
	if (sourceLeaves.length !== after.length)
		throw new Error(
			`utilitários: ${sourceLeaves.length} regras de origem × ${after.length} transformadas`,
		)

	const header = root.nodes
		.filter((n) => n.type === 'atrule' && !n.nodes && n.name !== 'property')
		.map((n) => `${n.toString()};`)
	const chains = []
	const chainIndex = new Map()
	const rules = []
	const classes = {}
	after.forEach((node, i) => {
		const chain = chainOf(node)
		const id = chain.join('\n')
		if (!chainIndex.has(id)) {
			chainIndex.set(id, chains.length)
			chains.push(chain)
		}
		const from = sourceLeaves[i]
		const names =
			from.type === 'rule' ? [...classNamesOf(postcss.root().append(from.clone()))] : []
		rules.push({ in: chainIndex.get(id), css: node.toString().replace(/\s*\n\s*/g, ' ') })
		// Sem classe (`@property`, `@keyframes`): vai sempre.
		if (names.length === 0) rules[i].always = true
		for (const name of names) {
			classes[name] ??= { name: finalName(name), rules: [] }
			classes[name].rules.push(i)
		}
	})
	return { header, chains, rules, classes }
}

/**
 * CSS só com os utilitários usados.
 * @param {ReturnType<typeof utilitiesManifest>} manifest
 * @param {Iterable<string>} used  classes, pelo nome de origem (`md:p-3`) ou final
 */
export function emitUtilities(manifest, used) {
	const byFinal = new Map(Object.entries(manifest.classes).map(([k, v]) => [v.name, k]))
	const keep = new Set()
	manifest.rules.forEach((rule, i) => {
		if (rule.always) keep.add(i)
	})
	const unknown = []
	for (const name of used) {
		const entry = manifest.classes[name] ?? manifest.classes[byFinal.get(name)]
		if (!entry) unknown.push(name)
		else for (const i of entry.rules) keep.add(i)
	}
	const out = [...manifest.header]
	const open = []
	const close = (to) => {
		while (open.length > to) {
			open.pop()
			out.push(`${'  '.repeat(open.length)}}`)
		}
	}
	// Na ordem de origem; regras vizinhas com o mesmo contexto dividem os blocos.
	for (const i of [...keep].sort((a, b) => a - b)) {
		const chain = manifest.chains[manifest.rules[i].in]
		let same = 0
		while (same < open.length && same < chain.length && open[same] === chain[same]) same++
		close(same)
		for (const at of chain.slice(same)) {
			out.push(`${'  '.repeat(open.length)}${at} {`)
			open.push(at)
		}
		out.push(`${'  '.repeat(open.length)}${manifest.rules[i].css}`)
	}
	close(0)
	return { css: `${out.join('\n')}\n`, rules: keep.size, unknown }
}
