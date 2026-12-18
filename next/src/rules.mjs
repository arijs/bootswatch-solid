/**
 * Manifesto regra a regra: cada regra do CSS gerado com as classes de que ela
 * precisa para casar com algum elemento. Serve para emitir só o que o código usa.
 *
 *   const { css } = emitRules(manifest, ['btn', 'btn-primary', 'el-button'])
 *
 * A conta é conservadora: uma regra só sai quando NENHUM dos seus seletores pode
 * casar com as classes usadas. Para cada seletor da lista:
 *
 *   .a.b .c            precisa de a, b e c
 *   .a:is(.b, .c)      precisa de a e de (b ou c)
 *   .a:not(.b)         precisa de a (o `:not` não exige nada)
 *   [class="x y"]      precisa de x e y
 *
 * As classes que toda marcação tem (carimbo, `vars`, tema) não contam. `@keyframes`
 * e `@property` ficam quando alguma regra que ficou cita o nome — ou quando nenhuma
 * regra do manifesto cita (não há como julgar daqui).
 */

import postcss from 'postcss'
import selectorParser from 'postcss-selector-parser'
import { leavesOf } from './split.mjs'

const parseSelectors = selectorParser()
const isHeader = (node) => node.type === 'atrule' && !node.nodes && node.name !== 'property'
const isKeyframes = (node) => node.type === 'atrule' && /keyframes$/.test(node.name)

const chainOf = (node) => {
	const chain = []
	for (let p = node.parent; p && p.type !== 'root'; p = p.parent)
		chain.unshift(`@${p.name} ${p.params}`.trim())
	return chain
}

/** Classes citadas em qualquer ponto do nó, fora de `:not()`. */
function classesIn(node, into = []) {
	node.walk((n) => {
		if (n.type === 'class') {
			let negated = false
			for (let p = n.parent; p && p !== node; p = p.parent)
				if (p.type === 'pseudo' && p.value === ':not') negated = true
			if (!negated) into.push(n.value)
		}
	})
	return into
}

/** Cláusulas de um seletor: todas têm de valer; cada uma é "alguma destas classes". */
export function clausesOf(selector) {
	const clauses = []
	for (const node of selector.nodes) {
		if (node.type === 'class') clauses.push([node.value])
		else if (node.type === 'pseudo' && node.value !== ':not' && node.nodes?.length) {
			const any = classesIn(node)
			if (any.length) clauses.push(any)
		} else if (
			node.type === 'attribute' &&
			node.attribute === 'class' &&
			node.operator === '='
		) {
			for (const name of (node.value ?? '').split(/\s+/).filter(Boolean)) clauses.push([name])
		}
	}
	return clauses
}

/**
 * @param {{ family?: string, css: string }[]} pieces  CSS já transformado, na ordem de carga
 * @param {object} [options]
 * @param {Iterable<string>} [options.free]  classes que toda marcação tem (nomes finais)
 */
export function rulesManifest(pieces, { free = [] } = {}) {
	const freeSet = new Set(free)
	const names = []
	const nameIndex = new Map()
	const indexOf = (name) => {
		if (!nameIndex.has(name)) {
			nameIndex.set(name, names.length)
			names.push(name)
		}
		return nameIndex.get(name)
	}
	const chains = []
	const chainIndex = new Map()
	const families = []
	const rules = []
	let header = null

	for (const { family, css } of pieces) {
		const root = postcss.parse(css)
		header ??= root.nodes.filter(isHeader).map((n) => `${n.toString()};`)
		const f = family === undefined ? undefined : families.push(family) - 1
		for (const node of leavesOf(root)) {
			if (isHeader(node)) continue
			const chain = chainOf(node)
			const id = chain.join('\n')
			if (!chainIndex.has(id)) {
				chainIndex.set(id, chains.length)
				chains.push(chain)
			}
			const rule = { in: chainIndex.get(id), css: node.toString().replace(/\s*\n\s*/g, ' ') }
			if (f !== undefined) rule.f = f
			if (isKeyframes(node)) rule.kf = node.params.trim()
			else if (node.type === 'atrule' && node.name === 'property')
				rule.prop = node.params.trim()
			else if (node.type === 'rule') {
				const need = []
				const seen = new Set()
				let always = false
				for (const selector of parseSelectors.astSync(node.selector).nodes) {
					const clauses = clausesOf(selector)
						.filter((any) => !any.some((name) => freeSet.has(name)))
						.map((any) => [...new Set(any.map(indexOf))].sort((a, b) => a - b))
					if (clauses.length === 0) {
						always = true
						break
					}
					const key = JSON.stringify(clauses)
					if (seen.has(key)) continue
					seen.add(key)
					// Compacto: cláusula de uma classe só vira o próprio índice.
					need.push(clauses.map((any) => (any.length === 1 ? any[0] : any)))
				}
				if (!always) rule.need = need
			}
			rules.push(rule)
		}
	}
	// `@keyframes`/`@property` que nenhuma regra daqui cita: ficam sempre.
	const text = rules.map((rule) => (rule.kf || rule.prop ? '' : rule.css)).join('\n')
	for (const rule of rules) {
		const name = rule.kf ?? rule.prop
		if (name && !text.includes(name)) {
			delete rule.kf
			delete rule.prop
		}
	}
	const out = { header: header ?? [], chains, names, rules }
	if (families.length) out.families = families
	return out
}

/**
 * CSS só com as regras que as classes usadas podem ativar.
 * @param {ReturnType<typeof rulesManifest>} manifest
 * @param {Iterable<string>} used  classes, pelo nome FINAL (ver `resolveUsed`)
 * @param {object} [options]
 * @param {string[]} [options.families]  só estas famílias (manifesto da base)
 * @param {string} [options.references]  CSS de fora que também pode citar os
 *   `@keyframes`/`@property` daqui (o do tema, ao emitir a base)
 */
export function emitRules(manifest, used, { families, references = '' } = {}) {
	const have = new Set()
	const index = new Map(manifest.names.map((name, i) => [name, i]))
	for (const name of used) if (index.has(name)) have.add(index.get(name))
	const wanted = families && new Set(families.map((f) => manifest.families?.indexOf(f)))
	const holds = (any) => (typeof any === 'number' ? have.has(any) : any.some((i) => have.has(i)))

	const keep = []
	const late = []
	// As citações contam em todas as famílias, mesmo emitindo só algumas.
	let text = references
	manifest.rules.forEach((rule, i) => {
		const emitted = !wanted || wanted.has(rule.f)
		if (rule.kf || rule.prop) {
			if (emitted) late.push(i)
		} else if (!rule.need || rule.need.some((clauses) => clauses.every(holds))) {
			if (emitted) keep.push(i)
			text += rule.css
		}
	})
	// `@keyframes` e `@property`: só os que as regras que ficaram citam.
	for (const i of late)
		if (text.includes(manifest.rules[i].kf ?? manifest.rules[i].prop)) keep.push(i)

	const out = [...manifest.header]
	const open = []
	const close = (to) => {
		while (open.length > to) {
			open.pop()
			out.push(`${'  '.repeat(open.length)}}`)
		}
	}
	// Na ordem de origem; regras vizinhas com o mesmo contexto dividem os blocos.
	for (const i of keep.sort((a, b) => a - b)) {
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
	return { css: `${out.join('\n')}\n`, rules: keep.length, total: manifest.rules.length }
}

/**
 * Nomes como o código escreve → nomes finais. Aceita a classe de origem (`md:p-3`),
 * a classe de elemento (`el-button`), `body`, ou já o nome final.
 * @returns {{ used: Set<string>, unknown: string[] }}
 */
export function resolveUsed(names, list) {
	const finals = new Set([
		...Object.values(names.classes),
		...Object.values(names.elements),
		names.root.body,
	])
	const used = new Set()
	const unknown = []
	for (const name of list) {
		if (name in names.classes) used.add(names.classes[name])
		else if (name.startsWith('el-') && name.slice(3) in names.elements)
			used.add(names.elements[name.slice(3)])
		else if (name === 'body') used.add(names.root.body)
		else if (finals.has(name)) used.add(name)
		else unknown.push(name)
	}
	return { used, unknown }
}
