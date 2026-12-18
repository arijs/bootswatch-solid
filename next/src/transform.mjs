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
	explicit,
	classNames,
	stats,
}) {
	const S = String(selectorParser.className({ value: scopeClass }))
	const cls = (value) => String(selectorParser.className({ value }))
	/** Classe do elemento `tag` (`button` → `el-button`, já com o nome final). */
	const elementClass = (tag) => namer.cls(`el-${tag.toLowerCase()}`)
	// Nós criados aqui que já amarram o composto a uma classe do pacote.
	const hooks = new WeakSet()
	const B = String(selectorParser.className({ value: bodyClass }))
	const pseudo = (value) => selectorParser.pseudo({ value })

	function native(selector, extra) {
		const parts = compounds(selector)
		let hasRoot = false
		for (const compound of parts) {
			for (const node of compound) {
				if (node.type === 'pseudo' && ROOT_PSEUDOS.has(node.value)) {
					// `:root` (0,1,0) → `:where(:scope).vars` (0,1,0).
					const at = pseudo(':where(:scope)')
					hooks.add(at)
					node.replaceWith(at, selectorParser.className({ value: varsClass }))
					hasRoot = true
				} else if (node.type === 'tag' && ROOT_TAGS.has(node.value.toLowerCase())) {
					// `html`/`body` (0,0,1) → `:where(:scope.body)` (0).
					const at = pseudo(`:where(:scope${B})`)
					hooks.add(at)
					node.replaceWith(at)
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
			const at = pseudo(':scope')
			hooks.add(at)
			twin.prepend(at)
			extra.push(twin)
		}
	}

	function stampedRoots(selector) {
		for (const node of [...selector.nodes]) {
			if (node.type === 'pseudo' && ROOT_PSEUDOS.has(node.value)) {
				// `:root` (0,1,0) → `.vars` (0,1,0): mesma especificidade.
				node.replaceWith(selectorParser.className({ value: varsClass }))
			} else if (node.type === 'tag' && ROOT_TAGS.has(node.value.toLowerCase())) {
				// `html`/`body` valem (0,0,1) e não existem na raiz de um tema (um <div>).
				// Vão inteiros para o `:where()`; a especificidade cai para 0.
				const stamp = pseudo(`:where(${S}${B})`)
				hooks.add(stamp)
				node.replaceWith(stamp)
			}
		}
	}

	/** Pseudo-classes cujo argumento é uma lista de seletores. */
	const SELECTOR_PSEUDOS = new Set([':is', ':where', ':not', ':has', ':matches'])
	const inSelectorContext = (node) => {
		for (let p = node.parent; p; p = p.parent)
			if (p.type === 'pseudo' && !SELECTOR_PSEUDOS.has(p.value.toLowerCase())) return false
		return true
	}

	/**
	 * Nenhum estilo implícito: `button` → a classe `el-button`, que o elemento tem de
	 * carregar. `:where(.el-button)` vale zero e `:not(_)` (casa com tudo) devolve a
	 * especificidade (0,0,1) do seletor de tag.
	 */
	function tagsToClasses(root) {
		const tags = []
		root.walkTags((node) => {
			if (inSelectorContext(node)) tags.push(node)
		})
		for (const node of tags) {
			const at = pseudo(`:where(${cls(elementClass(node.value))}):not(_)`)
			hooks.add(at)
			node.replaceWith(at)
		}
	}

	/** O composto já exige uma classe do pacote no elemento? */
	function isHooked(compound) {
		for (const node of compound) {
			if (node.type === 'class' || hooks.has(node)) return true
			if (node.type !== 'pseudo') continue
			const name = node.value.toLowerCase()
			if (name !== ':is' && name !== ':where') continue
			// `:is(.a, .b)`: só amarra se TODAS as alternativas amarram.
			if (node.nodes.length && node.nodes.every((sel) => isHooked(sel.nodes))) return true
		}
		return false
	}

	/** O composto cita alguma classe ou tag do pacote, fora de um `:not()`? */
	function namesAClass(compound) {
		for (const node of compound) {
			if (node.type === 'class' || hooks.has(node)) return true
			if (node.type !== 'pseudo' || node.value.toLowerCase() === ':not') continue
			// `[class*=btn-]` já virou um `:is(.a, .b)` escrito como texto (sem nós filhos).
			if (!node.nodes?.length && /^:(?:is|where)\([^)]*\./i.test(node.value)) return true
			if (node.nodes?.some((sel) => sel.nodes && namesAClass(sel.nodes))) return true
		}
		return false
	}

	/**
	 * Carimbo em cada composto. No modo carimbado, em todos (é o que prende a regra ao
	 * tema). No nativo explícito, só nos que não exigem classe nenhuma (`*`,
	 * `[type=button]`): o elemento precisa do carimbo para ser estilizado.
	 *
	 * Exceção: o composto que não cita classe nem tag fora de `:not()` (`*`, `:not(caption)`,
	 * `:last-child`; `:is(.btn, [class*=btn-])` cita, e continua carimbado) ligado
	 * por `>`, `+` ou `~` a um composto que já está preso — `.table > :not(caption) > * > *`.
	 * Ele só alcança filho ou irmão de um elemento que o autor marcou, então não é estilo
	 * implícito; exigir o carimbo ali obrigava a carimbar cada `<tbody>`, `<tr>` e `<td>`.
	 * Com o combinador descendente (espaço) o carimbo continua: sem ele a regra desceria
	 * por subárvores inteiras, inclusive a de um tema aninhado.
	 */
	function stampCompounds(selector, stamp, onlyBare) {
		const list = []
		let combinator = null
		for (const node of selector.nodes) {
			if (node.type === 'combinator') {
				combinator = node.value.trim()
				list.push({ combinator, nodes: [] })
			} else {
				if (!list.length) list.push({ combinator: null, nodes: [] })
				list[list.length - 1].nodes.push(node)
			}
		}
		let anchored = false
		for (const { combinator: before, nodes: compound } of list) {
			if (!compound.length) continue
			if (compound.some((n) => hooks.has(n) && /^:where\(:scope|^:scope/.test(n.value))) {
				anchored = true
				continue
			}
			if (
				scope === 'stamped' &&
				compound.some((n) => hooks.has(n) && n.value === `:where(${S}${B})`)
			) {
				anchored = true
				continue
			}
			const hooked = isHooked(compound)
			if (
				anchored &&
				!namesAClass(compound) &&
				(before === '>' || before === '+' || before === '~')
			)
				continue
			anchored = true
			if (onlyBare && hooked) continue
			insertBeforePseudoElement(selector, compound, pseudo(`:where(${stamp})`))
		}
	}

	/** Tags do composto em que `node` está (subindo pelos seletores que o contêm). */
	function tagsAround(node) {
		let child = node
		for (let sel = node.parent; sel; child = sel.parent, sel = sel.parent?.parent) {
			if (sel.type !== 'selector') break
			// O composto de `sel` que contém `child`.
			let compound = []
			let found = false
			for (const n of sel.nodes) {
				if (n.type === 'combinator') {
					if (found) break
					compound = []
				} else {
					compound.push(n)
					if (n === child) found = true
				}
			}
			const tags = new Set()
			for (const n of compound) {
				if (n.type === 'tag') tags.add(n.value.toLowerCase())
				else if (n.type === 'pseudo' && /^:(is|where)$/i.test(n.value))
					n.walkTags((t) => {
						tags.add(t.value.toLowerCase())
					})
			}
			if (tags.size) return [...tags]
			if (!sel.parent || sel.parent.type !== 'pseudo') break
		}
		return []
	}

	/**
	 * `[class*=btn-]` casa pelo TEXTO do atributo, que muda quando as classes são
	 * renomeadas. Vira `:is(.a, .b, …)` com as classes do tema que casavam — mesma
	 * especificidade (0,1,0). Sem renomeação fica como está.
	 */
	function classAttribute(node) {
		if (!node.operator) {
			// `[class]` = "tem alguma classe". Todo elemento estilizado tem as do pacote
			// (carimbo, tema, elemento); passa a ser "alguma ALÉM dessas", comparando o
			// atributo inteiro com a ordem canônica: carimbo, tema, elemento.
			const stamps = scope === 'stamped' ? [stampClass, scopeClass].filter(Boolean) : []
			const tags = explicit ? tagsAround(node) : []
			const bare = []
			if (tags.length === 0) {
				if (scope !== 'stamped') return
				bare.push(stamps.join(' '))
				if (stamps.length === 2) bare.push(`${stamps[1]} ${stamps[0]}`)
			}
			for (const tag of tags) {
				const el = elementClass(tag)
				if (scope === 'stamped') bare.push([...stamps, el].join(' '))
				// No nativo o carimbo é opcional em quem já tem a classe do elemento.
				else bare.push(el, `${stampClass} ${el}`)
			}
			node.replaceWith(pseudo(`:not(${bare.map((b) => `[class="${b}"]`).join(', ')})`))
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
			else stampedRoots(selector)
		})
		for (const twin of extra) root.append(twin)
		if (explicit) tagsToClasses(root)
		root.each((selector) => {
			if (scope === 'stamped') stampCompounds(selector, S, false)
			else if (explicit) stampCompounds(selector, cls(stampClass), true)
		})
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
 * @param {string} [opts.stampClass]  carimbo genérico. No modo carimbado todo elemento
 *   leva, além da classe do tema; no nativo explícito, os elementos que não têm
 *   outra classe do pacote.
 * @param {boolean} [opts.explicit=true]  nenhum estilo implícito: tags viram classes
 *   `el-<tag>` e todo composto exige uma classe do pacote no elemento.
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
		explicit = true,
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
		explicit,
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
