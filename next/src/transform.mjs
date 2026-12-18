/**
 * Transforma o `bootstrap.css` compilado de um tema (Bootstrap/Bootswatch 6) no
 * CSS de um tema delimitado. Dois eixos independentes:
 *
 *   nomes  — `namer` (prefixo + hash opcionais; ver names.mjs)
 *   escopo — `scope`:
 *     'native'   embrulha as regras em `@scope (.tema) to (.raiz)`. A marcação é a
 *                do Bootstrap; só a raiz do tema leva classes.
 *     'stamped'  cada elemento estilizado leva a classe do tema; cada composto de
 *                cada seletor ganha `:where(.tema)`. Não depende de `@scope`.
 *
 * Nos dois modos a raiz do tema é um elemento com `.tema.vars`: a classe `vars`
 * recebe o que era de `:root` (as custom properties do tema) e marca onde um tema
 * começa. As regras de `html`/`body` ficam numa classe à parte, `body`, opcional. Nenhum modo altera a especificidade das regras de origem:
 * `@scope` não soma especificidade e `:where()` vale zero.
 */

import postcss from 'postcss'
import selectorParser from 'postcss-selector-parser'

/** At-rules de nome global: não podem (ou não fazem sentido) dentro de `@scope`. */
const GLOBAL_AT_RULES = new Set(['charset', 'import', 'property', 'font-face', 'keyframes'])
const ROOT_PSEUDOS = new Set([':root', ':host'])
const ROOT_TAGS = new Set(['html', 'body'])
const LEGACY_PSEUDO_ELEMENTS = new Set([':before', ':after', ':first-line', ':first-letter'])
const MODE_ATTRIBUTE = 'data-bs-theme'
const BS_VAR = /--bs-[A-Za-z0-9_-]+/g

const isKeyframes = (node) => node?.type === 'atrule' && /keyframes$/.test(node.name)
const isPseudoElement = (n) =>
	n.type === 'pseudo' && (n.value.startsWith('::') || LEGACY_PSEUDO_ELEMENTS.has(n.value))

/** Divide um seletor complexo nos seus compostos (os nós entre combinadores). */
function compounds(selector) {
	const out = [[]]
	for (const node of selector.nodes) {
		if (node.type === 'combinator') out.push([])
		else out[out.length - 1].push(node)
	}
	return out.filter((c) => c.length > 0)
}

function insertBeforePseudoElement(selector, compound, node) {
	const at = compound.find(isPseudoElement)
	if (at) selector.insertBefore(at, node)
	else selector.insertAfter(compound[compound.length - 1], node)
}

/** Casa um nome de classe com um seletor de atributo `[class<op>valor]`. */
const CLASS_MATCH = {
	'*=': (name, v) => name.includes(v),
	'^=': (name, v) => name.startsWith(v),
	'$=': (name, v) => name.endsWith(v),
	'~=': (name, v) => name === v,
	'=': (name, v) => name === v,
	'|=': (name, v) => name === v || name.startsWith(`${v}-`),
}

function createSelectorTransform({
	scope,
	namer,
	scopeClass,
	varsClass,
	bodyClass,
	stampClass,
	classNames,
	stats,
}) {
	const S = String(selectorParser.className({ value: scopeClass }))
	const B = String(selectorParser.className({ value: bodyClass }))
	const pseudo = (value) => selectorParser.pseudo({ value })

	function native(selector, extra) {
		const parts = compounds(selector)
		let hasRoot = false
		for (const compound of parts) {
			for (const node of compound) {
				if (node.type === 'pseudo' && ROOT_PSEUDOS.has(node.value)) {
					// `:root` (0,1,0) → `:where(:scope).vars` (0,1,0).
					node.replaceWith(
						pseudo(':where(:scope)'),
						selectorParser.className({ value: varsClass }),
					)
					hasRoot = true
				} else if (node.type === 'tag' && ROOT_TAGS.has(node.value.toLowerCase())) {
					// `html`/`body` (0,0,1) → `:where(:scope.body)` (0).
					node.replaceWith(pseudo(`:where(:scope${B})`))
					hasRoot = true
				}
			}
		}
		// Dentro de `@scope` um seletor sem `:scope` só casa com DESCENDENTES da raiz.
		// O atributo de modo (`data-bs-theme`) também vale na própria raiz do tema.
		const first = parts[0]
		if (
			!hasRoot &&
			first?.length === 1 &&
			first[0].type === 'attribute' &&
			first[0].attribute === MODE_ATTRIBUTE
		) {
			const twin = selector.clone()
			twin.prepend(pseudo(':scope'))
			extra.push(twin)
		}
	}

	function stamped(selector) {
		const done = new Set()
		for (const node of [...selector.nodes]) {
			if (node.type === 'pseudo' && ROOT_PSEUDOS.has(node.value)) {
				// `:root` (0,1,0) → `.vars` (0,1,0): mesma especificidade.
				node.replaceWith(selectorParser.className({ value: varsClass }))
			} else if (node.type === 'tag' && ROOT_TAGS.has(node.value.toLowerCase())) {
				// `html`/`body` valem (0,0,1) e não existem na raiz de um tema (um <div>).
				// Vão inteiros para o `:where()`; a especificidade cai para 0.
				const stamp = pseudo(`:where(${S}${B})`)
				node.replaceWith(stamp)
				done.add(stamp)
			}
		}
		for (const compound of compounds(selector)) {
			if (compound.some((n) => done.has(n))) continue
			insertBeforePseudoElement(selector, compound, pseudo(`:where(${S})`))
		}
	}

	/**
	 * `[class*=btn-]` casa pelo TEXTO do atributo, que muda quando as classes são
	 * renomeadas. Vira `:is(.a, .b, …)` com as classes do tema que casavam — mesma
	 * especificidade (0,1,0). Sem renomeação fica como está.
	 */
	function classAttribute(node) {
		if (!node.operator) {
			// `[class]` = "tem alguma classe". No modo carimbado todo elemento tem a
			// do tema; "alguma classe" passa a ser "alguma além do carimbo".
			if (scope !== 'stamped') return
			const only = stampClass
				? `[class="${stampClass} ${scopeClass}"], [class="${scopeClass} ${stampClass}"]`
				: `[class="${scopeClass}"]`
			node.replaceWith(pseudo(`:not(${only})`))
			return
		}
		const match = CLASS_MATCH[node.operator]
		const matched = match ? [...classNames].filter((n) => match(n, node.value)) : []
		if (matched.every((n) => namer.cls(n) === n)) return
		const list = matched.map((n) => String(selectorParser.className({ value: namer.cls(n) })))
		stats.classAttributes++
		node.replaceWith(pseudo(`:is(${list.join(', ')})`))
	}

	const processor = selectorParser((root) => {
		root.walkAttributes((node) => {
			if (node.attribute === 'class') classAttribute(node)
		})
		root.walkClasses((node) => {
			node.value = namer.cls(node.value)
		})
		const extra = []
		root.each((selector) => {
			if (scope === 'native') native(selector, extra)
			else stamped(selector)
		})
		for (const twin of extra) root.append(twin)
	})

	return (selector) => {
		const out = processor.processSync(selector, { lossless: true })
		// `:root, :host` viram o mesmo seletor: fica um só.
		const list = postcss.list.comma(out)
		return [...new Set(list)].join(',\n')
	}
}

/** Embrulha em `@scope` o que estiver solto, preservando as camadas `@layer`. */
function wrapInScope(container, params) {
	let pending = []
	const flush = (before) => {
		if (pending.length === 0) return
		const block = postcss.atRule({ name: 'scope', params })
		if (before) before.before(block)
		else container.append(block)
		block.append(pending)
		pending = []
	}
	for (const node of [...container.nodes]) {
		const isGlobal = node.type === 'atrule' && GLOBAL_AT_RULES.has(node.name)
		const isLayer = node.type === 'atrule' && node.name === 'layer'
		if (node.type === 'comment' || isGlobal || isLayer) {
			flush(node)
			if (isLayer && node.nodes) wrapInScope(node, params)
		} else pending.push(node)
	}
	flush(null)
}

/**
 * @param {string} css  bootstrap.css compilado de um tema
 * @param {object} opts
 * @param {'native'|'stamped'} opts.scope
 * @param {ReturnType<import('./names.mjs').createNamer>} opts.namer
 * @param {string} opts.scopeClass  classe (já nomeada) do tema, ex. `bsw-darkly`
 * @param {string} opts.varsClass   classe (já nomeada) que recebe as custom properties do
 *   tema (o papel de `:root`); marca a raiz de qualquer tema, ex. `bsw-vars`
 * @param {string} opts.bodyClass   classe (já nomeada) que recebe as regras de `html`/`body`
 */
/** Custom properties `--bs-*` declaradas num CSS (nomes de origem). */
export function declaredVars(css) {
	const out = new Set()
	for (const m of css.matchAll(/(?:^|[{;\s])(--bs-[A-Za-z0-9_-]+)\s*:/g)) out.add(m[1])
	return out
}

const ROOT_ONLY = /^(?:\s*(?::root|:host)\s*(?:,|$))+$/

/**
 * @param {Iterable<string>} [opts.resetVars]  vars (nomes de origem) que outros temas
 *   declaram. As que este tema não declara na raiz voltam a `initial` nela, para que
 *   um tema aninhado em outro não herde as custom properties do de fora.
 */
/** Nomes de classe (de origem) usados nos seletores de um CSS. */
export function classNamesOf(root, into = new Set()) {
	const collect = selectorParser((sel) => {
		sel.walkClasses((node) => {
			into.add(node.value)
		})
	})
	root.walkRules((rule) => {
		if (!isKeyframes(rule.parent) && rule.selector.includes('.'))
			collect.processSync(rule.selector)
	})
	return into
}

/** Nomes (de origem) dos `@keyframes` definidos num CSS. */
export function keyframeNamesOf(root, into = new Set()) {
	root.walkAtRules((rule) => {
		if (isKeyframes(rule)) into.add(rule.params.trim())
	})
	return into
}

/**
 * @param {string | import('postcss').Root} css
 * @param {Iterable<string>} [opts.classNames]     classes conhecidas (padrão: as do
 *   próprio CSS). Passe o conjunto completo ao transformar um CSS em pedaços.
 * @param {Iterable<string>} [opts.keyframeNames]  idem, para os `@keyframes`.
 * @param {string} [opts.stampClass]  modo carimbado com base compartilhada: a classe
 *   genérica que todo elemento leva além da do tema.
 */
export function transform(
	css,
	{
		scope,
		namer,
		scopeClass,
		varsClass,
		bodyClass,
		resetVars,
		stampClass,
		classNames: knownClasses,
		keyframeNames,
	},
) {
	if (scope !== 'native' && scope !== 'stamped')
		throw new Error(`scope deve ser 'native' ou 'stamped' (veio ${JSON.stringify(scope)})`)
	const root = typeof css === 'string' ? postcss.parse(css) : css.clone()
	const renameVars = (text) => text.replace(BS_VAR, (v) => namer.cssVar(v))

	// Keyframes: nome global. Renomeado junto com as classes.
	const keyframes = new Map()
	for (const name of keyframeNames ?? keyframeNamesOf(root))
		keyframes.set(name, namer.keyframes(name))
	const keyframesRef = keyframes.size
		? new RegExp(`(?<![\\w-])(${[...keyframes.keys()].join('|')})(?![\\w-])`, 'g')
		: null
	const usesKeyframes = (prop) =>
		/^(-webkit-)?animation(-name)?$/.test(prop) ||
		(prop.startsWith('--') && prop.includes('animation'))

	// Classes do tema: os seletores `[class*=…]` são resolvidos contra esta lista.
	const classNames = new Set(knownClasses ?? classNamesOf(root))

	const stats = { rules: 0, declarations: 0, classAttributes: 0, resetVars: 0 }
	const rootVars = new Set()
	const transformSelector = createSelectorTransform({
		scope,
		namer,
		scopeClass,
		varsClass,
		bodyClass,
		stampClass,
		classNames,
		stats,
	})

	root.walk((node) => {
		if (node.type === 'atrule') {
			if (isKeyframes(node)) node.params = keyframes.get(node.params.trim())
			else if (node.name === 'property') node.params = renameVars(node.params)
		} else if (node.type === 'rule') {
			if (isKeyframes(node.parent)) return
			if (ROOT_ONLY.test(node.selector))
				node.walkDecls(/^--bs-/, (decl) => {
					rootVars.add(decl.prop)
				})
			node.selector = transformSelector(node.selector)
			stats.rules++
		} else if (node.type === 'decl') {
			stats.declarations++
			const source = node.prop
			node.prop = renameVars(source)
			let value = renameVars(node.value)
			if (keyframesRef && usesKeyframes(source))
				value = value.replace(keyframesRef, (name) => keyframes.get(name))
			node.value = value
		}
	})

	const reset = [...(resetVars ?? [])].filter((v) => !rootVars.has(v)).sort()
	if (reset.length) {
		// Na camada mais fraca e com especificidade zero: qualquer declaração do
		// próprio tema ganha.
		const S = String(selectorParser.className({ value: scopeClass }))
		const V = String(selectorParser.className({ value: varsClass }))
		const rule = postcss.rule({
			selector: scope === 'native' ? `:where(:scope${V})` : `:where(${S}${V})`,
			raws: { before: '\n  ', after: '\n  ', semicolon: true },
		})
		for (const v of reset)
			rule.append(
				postcss.decl({
					prop: namer.cssVar(v),
					value: 'initial',
					raws: { before: '\n    ' },
				}),
			)
		stats.resetVars = reset.length
		const order = root.nodes.find((n) => n.type === 'atrule' && n.name === 'layer' && !n.nodes)
		if (order) {
			const layer = postcss.atRule({
				name: 'layer',
				params: postcss.list.comma(order.params)[0],
			})
			layer.append(rule)
			order.after(layer)
		} else {
			const last = root.nodes.findLast(
				(n) => n.type === 'atrule' && /^(charset|import)$/.test(n.name),
			)
			if (last) last.after(rule)
			else root.prepend(rule)
		}
	}

	if (scope === 'native') {
		const sel = (name) => String(selectorParser.className({ value: name }))
		wrapInScope(root, `(${sel(scopeClass)}) to (${sel(varsClass)})`)
	}

	return { css: root.toString(), stats }
}
