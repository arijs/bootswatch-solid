/**
 * Separa o CSS dos temas em BASE (o que é igual em todos) e TEMA (o resto), e a
 * base em famílias (o parcial Sass de origem de cada regra).
 *
 * A unidade é a "folha": uma regra de estilo, ou uma at-rule indivisível
 * (`@keyframes`, `@property`, `@font-face`, `@import`…). Cada folha de um tema vai
 * para um lado só — nunca há uma regra na base "corrigida" por outra no tema.
 *
 * O que a separação muda é a ORDEM: dentro de uma mesma `@layer`, as regras do
 * tema deixam de estar intercaladas com as da base. Ordem só decide entre regras
 * de mesma especificidade que mexem na mesma propriedade do mesmo elemento; a
 * base perde ("rebaixa" para os temas) toda regra que possa disputar assim com
 * uma regra de tema. O que sobra na base não depende da ordem de carga.
 */

import postcss from 'postcss'
import selectorParser from 'postcss-selector-parser'

const isKeyframes = (node) => node?.type === 'atrule' && /keyframes$/.test(node.name)
const ATOMIC = new Set(['property', 'font-face', 'import', 'charset', 'namespace'])
const squash = (text) => text.replace(/\s+/g, ' ').trim()

/** Uma folha é uma regra, ou uma at-rule que não se divide. */
function isLeaf(node) {
	if (node.type === 'rule') return !isKeyframes(node.parent)
	if (node.type !== 'atrule') return false
	return !node.nodes || isKeyframes(node) || ATOMIC.has(node.name)
}

/** Folhas em ordem de documento. */
export function leavesOf(root) {
	const out = []
	const visit = (container) => {
		for (const node of container.nodes ?? []) {
			if (isLeaf(node)) out.push(node)
			else if (node.type === 'atrule') visit(node)
		}
	}
	visit(root)
	return out
}

const context = (node) => {
	const chain = []
	for (let p = node.parent; p && p.type !== 'root'; p = p.parent)
		chain.unshift(`@${p.name} ${squash(p.params)}`)
	return chain
}

/** Camada (`@layer`) em que a folha está; '' = fora de qualquer camada. */
const layerOf = (node) => {
	for (let p = node.parent; p && p.type !== 'root'; p = p.parent)
		if (p.type === 'atrule' && p.name === 'layer') return squash(p.params)
	return ''
}

/**
 * Unidades de uma folha: cada declaração de uma regra, ou a at-rule inteira.
 * É nesse grão que a base e os temas se separam.
 */
const unitsOf = (leaf) =>
	leaf.type === 'rule' ? leaf.nodes.filter((n) => n.type === 'decl') : [leaf]

/** Cópia de `root` só com as unidades escolhidas; o que ficar vazio (e comentários) sai. */
export function subset(root, keep) {
	const copy = root.clone()
	let i = 0
	for (const leaf of leavesOf(copy))
		for (const unit of unitsOf(leaf)) if (!keep(i++)) unit.remove()
	copy.walkComments((c) => {
		c.remove()
	})
	let changed = true
	while (changed) {
		changed = false
		copy.walk((node) => {
			if (node.type !== 'decl' && node.nodes && node.nodes.length === 0) {
				node.remove()
				changed = true
			}
		})
	}
	return copy
}

// ── Análise de conflito de ordem ─────────────────────────────────────────────

/** Especificidade (a, b, c) de um seletor complexo já analisado. */
function specificity(selector) {
	let a = 0
	let b = 0
	let c = 0
	const add = (s) => {
		a += s[0]
		b += s[1]
		c += s[2]
	}
	const max = (node) =>
		node.nodes.reduce(
			(best, sel) => {
				const s = specificity(sel)
				return s[0] - best[0] || s[1] - best[1] || s[2] - best[2] > 0 ? s : best
			},
			[0, 0, 0],
		)
	for (const node of selector.nodes) {
		if (node.type === 'id') a++
		else if (node.type === 'class' || node.type === 'attribute') b++
		else if (node.type === 'tag') c++
		else if (node.type === 'pseudo') {
			const name = node.value.toLowerCase()
			if (name === ':where') continue
			if (name === ':is' || name === ':not' || name === ':has' || name === ':matches')
				add(max(node))
			else if (
				name.startsWith('::') ||
				/^:(before|after|first-line|first-letter)$/.test(name)
			)
				c++
			else b++
		}
	}
	return [a, b, c]
}

/** O composto-sujeito (o último) de um seletor: tag, classes e pseudo-elemento. */
function subject(selector) {
	let nodes = []
	for (const node of selector.nodes) {
		if (node.type === 'combinator') nodes = []
		else nodes.push(node)
	}
	const classes = new Set()
	let tag = null
	let pseudoElement = ''
	for (const node of nodes) {
		if (node.type === 'class') classes.add(node.value)
		else if (node.type === 'tag') tag = node.value.toLowerCase()
		else if (node.type === 'pseudo' && node.value.startsWith('::')) pseudoElement = node.value
	}
	return { classes, tag, pseudoElement }
}

/** `btn-group-sm` → `btn`: o componente a que a classe pertence, por convenção. */
const stem = (cls) => cls.replace(/^[a-z0-9]+:/, '').split('-')[0]

const SHORTHAND =
	/^(margin|padding|border|inset|background|font|flex|grid|gap|overflow|transition|animation|outline|text-decoration|place|list-style|mask|scroll|container|columns?|translate|rotate|scale)(-|$)/
const BOX_SIDE = /^(top|right|bottom|left)$/
const SIZE = /^(min-|max-)?(width|height|inline-size|block-size)$/

/** Grupo de propriedades que se sobrepõem (`border` e `border-top-color` → `border`). */
function propertyGroup(prop) {
	if (prop.startsWith('--')) return prop
	const p = prop.toLowerCase()
	if (BOX_SIDE.test(p)) return 'inset'
	if (SIZE.test(p)) return 'size'
	const m = p.match(SHORTHAND)
	return m ? m[1] : p
}

const parseSelectors = selectorParser()

/** Sujeito e especificidade de cada seletor de uma regra. */
const describeSelectors = (rule) =>
	parseSelectors.astSync(rule.selector).nodes.map((sel) => ({
		spec: specificity(sel).join(','),
		...subject(sel),
	}))

function mayTargetSameElement(a, b, custom) {
	if (a.pseudoElement !== b.pseudoElement) return false
	if (a.tag && b.tag && a.tag !== b.tag) return false
	// Custom properties têm o nome do componente: se as duas regras declaram a
	// mesma, é o mesmo componente.
	if (custom) return true
	// Sem classe no sujeito (`> *`, `[data-x]`, tag): pode ser qualquer elemento.
	if (a.classes.size === 0 || b.classes.size === 0) return true
	const stems = new Set([...a.classes].map(stem))
	for (const cls of b.classes) if (a.classes.has(cls) || stems.has(stem(cls))) return true
	return false
}

/** Duas declarações (da mesma camada e do mesmo grupo de propriedade) em que a ordem decide? */
function orderMatters(a, b) {
	if (a.value === b.value && a.prop === b.prop) return false
	const custom = a.group.startsWith('--')
	for (const sa of a.selectors)
		for (const sb of b.selectors)
			if (sa.spec === sb.spec && mayTargetSameElement(sa, sb, custom)) return true
	return false
}

// ── Partição ─────────────────────────────────────────────────────────────────

/**
 * @param {Map<string, string>} sources  tema → CSS compilado. O primeiro é a
 *   REFERÊNCIA: a base sai dele (ordem e posições de origem).
 * @param {object} [opts]
 * @param {(rule: import('postcss').Rule) => boolean} [opts.forceTheme]  regras que
 *   têm de ficar nos temas mesmo sendo iguais em todos.
 */
export function partition(sources, { forceTheme } = {}) {
	const parsed = new Map()
	for (const [theme, css] of sources) {
		const root = postcss.parse(css)
		const units = []
		// Chave + ordinal: a mesma declaração pode aparecer mais de uma vez.
		const seen = new Map()
		for (const leaf of leavesOf(root)) {
			const head = `${context(leaf).join(' | ')} || ${leaf.type === 'rule' ? squash(leaf.selector) : ''}`
			for (const node of unitsOf(leaf)) {
				const text = `${head} || ${squash(node.toString())}`
				const n = seen.get(text) ?? 0
				seen.set(text, n + 1)
				units.push({ key: `${n}#${text}`, node, leaf })
			}
		}
		parsed.set(theme, { root, units })
	}
	const [reference] = sources.keys()
	const ref = parsed.get(reference)

	// Iguais em todos os temas.
	const shared = new Set(ref.units.map((u) => u.key))
	for (const { units } of parsed.values()) {
		const own = new Set(units.map((u) => u.key))
		for (const key of shared) if (!own.has(key)) shared.delete(key)
	}
	const sharedCount = shared.size

	const selectorCache = new Map()
	const info = new Map()
	const describe = ({ key, node, leaf }) => {
		if (info.has(key)) return info.get(key)
		let d = null
		if (leaf.type === 'rule') {
			if (!selectorCache.has(leaf)) selectorCache.set(leaf, describeSelectors(leaf))
			d = {
				slot: `${layerOf(leaf)}\n${propertyGroup(node.prop)}${node.important ? '!' : ''}`,
				group: propertyGroup(node.prop),
				prop: node.prop,
				value: squash(node.value),
				selectors: selectorCache.get(leaf),
			}
		}
		info.set(key, d)
		return d
	}
	const queue = []
	const queued = new Set()
	const enqueue = (unit) => {
		if (queued.has(unit.key)) return
		queued.add(unit.key)
		const d = describe(unit)
		if (d) queue.push(d)
	}
	for (const { units } of parsed.values())
		for (const u of units) if (!shared.has(u.key)) enqueue(u)
	if (forceTheme)
		for (const u of ref.units)
			if (shared.has(u.key) && u.leaf.type === 'rule' && forceTheme(u.leaf)) {
				shared.delete(u.key)
				enqueue(u)
			}

	// Índice da base por camada + grupo de propriedade.
	const index = new Map()
	for (const u of ref.units) {
		if (!shared.has(u.key)) continue
		const d = describe(u)
		if (!d) continue
		if (!index.has(d.slot)) index.set(d.slot, [])
		index.get(d.slot).push(u)
	}

	// Fecho: rebaixa o que disputa com declaração de tema; o rebaixado passa a disputar também.
	while (queue.length) {
		const t = queue.pop()
		for (const u of index.get(t.slot) ?? []) {
			if (!shared.has(u.key)) continue
			if (!orderMatters(t, info.get(u.key))) continue
			shared.delete(u.key)
			enqueue(u)
		}
	}

	const themes = new Map()
	for (const [theme, { root, units }] of parsed)
		themes.set(
			theme,
			subset(root, (i) => !shared.has(units[i].key)),
		)
	return {
		reference,
		base: subset(ref.root, (i) => shared.has(ref.units[i].key)),
		themes,
		stats: {
			units: ref.units.length,
			shared: sharedCount,
			demoted: sharedCount - shared.size,
			base: shared.size,
		},
	}
}

// ── Famílias ─────────────────────────────────────────────────────────────────

/** Mixins que emitem regras em nome de um parcial. */
const MIXIN_FAMILY = {
	'form-validation': 'forms/validation',
	'visually-hidden': 'helpers/visually-hidden',
	grid: 'layout/grid',
	utilities: 'utilities',
}

/**
 * Arquivo Sass de origem → família. `scss/forms/_check.scss` → `forms/check`.
 * O que não vem de um parcial de componente (tokens, `@layer`, banner) é `root`.
 */
export function familyOfSource(source) {
	const m = source?.match(/(?:^|\/)scss\/(.+)\.scss$/)
	if (!m) return 'root'
	const name = m[1].replace(/(^|\/)_/g, '$1')
	if (name.startsWith('mixins/')) return MIXIN_FAMILY[name.slice(7)] ?? 'root'
	if (name === 'colors' || name === 'root') return 'root'
	if (name === 'utilities/api') return 'utilities'
	return name
}

/** Famílias que também saem divididas por breakpoint (`base`, `sm`, `md`…). */
const BY_BREAKPOINT = new Set(['utilities', 'layout/grid'])
const BREAKPOINT_MEDIA = /^\(width >= [\d.]+px\)$/

/**
 * Divide a base por família.
 *
 * @param {import('postcss').Root} base  saída de `partition` (as folhas guardam a
 *   posição no CSS de referência)
 * @param {(position: { line: number, column: number }) => string | null} sourceAt
 *   posição no CSS de referência → arquivo de origem (do source map)
 * A ordem entre famílias de uma mesma `@layer` importa (regras de mesma
 * especificidade): carregue-as na ordem de `order`.
 *
 * @returns {{
 *   families: Map<string, import('postcss').Root>,
 *   parts: Map<string, Map<string, import('postcss').Root>>,
 *   order: string[]
 * }}
 */
export function splitFamilies(base, sourceAt, { familyOf = familyOfSource } = {}) {
	const leaves = leavesOf(base)
	const family = leaves.map((leaf) =>
		familyOf(sourceAt({ line: leaf.source.start.line, column: leaf.source.start.column - 1 })),
	)
	// subset() conta por unidade; aqui a escolha é por folha.
	const pick = (test) => {
		const flags = []
		leaves.forEach((leaf, i) => {
			const keep = test(i)
			for (const _ of unitsOf(leaf)) flags.push(keep)
		})
		return subset(base, (u) => flags[u])
	}

	const families = new Map()
	for (const name of [...new Set(family)].sort())
		families.set(
			name,
			pick((i) => family[i] === name),
		)

	// Partes por breakpoint: o nome vem do prefixo das classes (`md:p-3` → `md`).
	const parts = new Map()
	const breakpointOf = new Map()
	const mediaOf = (leaf) => {
		for (let p = leaf.parent; p && p.type !== 'root'; p = p.parent)
			if (
				p.type === 'atrule' &&
				p.name === 'media' &&
				BREAKPOINT_MEDIA.test(squash(p.params))
			)
				return squash(p.params)
		return null
	}
	leaves.forEach((leaf, i) => {
		const media = BY_BREAKPOINT.has(family[i]) ? mediaOf(leaf) : null
		if (!media || leaf.type !== 'rule') return
		const prefix = leaf.selector.match(/\.((?:\\[0-9a-f]+ ?)?[a-z0-9]+)\\:/i)?.[1]
		if (!prefix) return
		const name = prefix.replace(/^\\([0-9a-f]+) ?/i, (_, hex) =>
			String.fromCodePoint(parseInt(hex, 16)),
		)
		const votes = breakpointOf.get(media) ?? new Map()
		votes.set(name, (votes.get(name) ?? 0) + 1)
		breakpointOf.set(media, votes)
	})
	const nameOf = (media) =>
		media && breakpointOf.has(media)
			? [...breakpointOf.get(media)].sort((a, b) => b[1] - a[1])[0][0]
			: 'base'
	for (const name of BY_BREAKPOINT) {
		if (!families.has(name)) continue
		const part = leaves.map((leaf, i) => (family[i] === name ? nameOf(mediaOf(leaf)) : null))
		const byPart = new Map()
		for (const p of new Set(part.filter(Boolean)))
			byPart.set(
				p,
				pick((i) => part[i] === p),
			)
		parts.set(name, byPart)
	}

	// Ordem canônica: a de origem. Carregar as famílias nessa ordem reproduz o CSS original.
	const order = [...new Set(family)]
	/** Várias famílias num arquivo só, com as regras na ordem de origem. */
	const select = (test) => pick((i) => test(family[i]))
	return { families, parts, order, select }
}
