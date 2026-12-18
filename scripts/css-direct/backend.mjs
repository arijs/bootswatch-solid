/**
 * Backend CSS direto (spike) — transforma o IR do conversor literal em CSS final,
 * sem passar por `.css.ts` nem pelo vanilla-extract.
 *
 * O IR vem de `emitLiteralStyles(theme, { dryRun: true })` (scripts/generate-ve-literal/
 * emit.mjs): as MESMAS regras que o backend VE escreve como `globalStyle(...)`, com o
 * seletor já traduzido para refs `${simbolo}` e as declarações ainda em CSS cru.
 *
 * Aqui só resta: dar nome a cada símbolo, trocar `--bs-*` conhecidas pelo nome
 * hasheado e serializar.
 */

import { createHash } from 'node:crypto'

/**
 * Nomes estáveis: o hash depende SÓ do tipo + nome do símbolo. Remover ou reordenar
 * exports não muda o hash de mais ninguém (no VE o hash vem de um contador por
 * arquivo — foi o que trocou 91 hashes na 0.2.1).
 */
export function createNamer({ prefix = 'b', length = 7 } = {}) {
	const byKey = new Map() // 'c:btn' → 'b1x9k2f'
	const byName = new Map() // 'b1x9k2f' → 'c:btn'
	function name(kind, symbol) {
		const key = `${kind}:${symbol}`
		let n = byKey.get(key)
		if (n) return n
		const digest = createHash('sha1').update(key).digest()
		n =
			prefix +
			BigInt(`0x${digest.subarray(0, 8).toString('hex')}`)
				.toString(36)
				.slice(0, length)
		const clash = byName.get(n)
		if (clash && clash !== key) throw new Error(`colisão de hash: ${key} × ${clash} → ${n}`)
		byKey.set(key, n)
		byName.set(n, key)
		return n
	}
	return {
		cls: (symbol) => name('c', symbol),
		cssVar: (symbol) => `--${name('v', symbol)}`,
		/** { classes: {simbolo: nome}, vars: {simbolo: '--nome'} } — o "contract" publicável. */
		manifest() {
			const classes = {}
			const vars = {}
			for (const [key, n] of [...byKey].sort()) {
				const symbol = key.slice(2)
				if (key.startsWith('c:')) classes[symbol] = n
				else vars[symbol] = `--${n}`
			}
			return { classes, vars }
		},
	}
}

const VAR_NAME = /--[A-Za-z0-9_-]+/g

/** `${btn}` → `.b1x9k2f`. */
function renderSelector(veSelector, namer) {
	return veSelector.replace(/\$\{(\w+)\}/g, (_, sym) => `.${namer.cls(sym)}`)
}

/** Troca toda `--bs-*` registrada (declarada ou lida, em qualquer profundidade). */
function renameVars(text, cssVarToSymbol, namer) {
	return text.replace(VAR_NAME, (v) => {
		const sym = cssVarToSymbol(v)
		return sym ? namer.cssVar(sym) : v
	})
}

function renderDeclarations(declarations, cssVarToSymbol, namer, indent) {
	const out = []
	for (const [prop, value] of Object.entries(declarations)) {
		const p = prop.startsWith('--') ? renameVars(prop, cssVarToSymbol, namer) : prop
		out.push(`${indent}${p}: ${renameVars(value, cssVarToSymbol, namer)};`)
	}
	return out
}

function atRuleHeader(raw) {
	if (raw.startsWith('supports ')) return `@supports ${raw.slice(9)}`
	if (raw.startsWith('container ')) return `@container ${raw.slice(10)}`
	return `@media ${raw}`
}

function renderKeyframes(item, cssVarToSymbol, namer) {
	const lines = [`@keyframes ${item.name} {`]
	for (const step of item.steps) {
		if (step.type !== 'keyframe') continue
		lines.push(`  ${step.values.join(', ')} {`)
		const decls = {}
		for (const d of step.declarations ?? []) {
			if (d.type === 'declaration') decls[d.property] = d.value
		}
		lines.push(...renderDeclarations(decls, cssVarToSymbol, namer, '    '), '  }')
	}
	lines.push('}')
	return lines.join('\n')
}

/**
 * Serializa uma lista de itens do IR, NA ORDEM DA FONTE.
 * Regras vizinhas sob a mesma at-rule dividem um único bloco (como na fonte);
 * at-rules aninhadas são preservadas inteiras (o backend VE só emite a mais externa).
 */
export function renderCss(items, { cssVarToSymbol, namer }) {
	const out = []
	let open = [] // pilha de at-rules abertas
	const closeTo = (depth) => {
		while (open.length > depth) out.push(`${'  '.repeat(open.length - 1)}}`) && open.pop()
	}
	for (const item of items) {
		if (item.kind === 'keyframes') {
			closeTo(0)
			out.push(renderKeyframes(item, cssVarToSymbol, namer))
			continue
		}
		let common = 0
		while (common < open.length && open[common] === item.media[common]) common++
		closeTo(common)
		for (const m of item.media.slice(common)) {
			out.push(`${'  '.repeat(open.length)}${atRuleHeader(m)} {`)
			open = [...open, m]
		}
		const pad = '  '.repeat(open.length)
		out.push(`${pad}${renderSelector(item.veSelector, namer)} {`)
		out.push(...renderDeclarations(item.declarations, cssVarToSymbol, namer, `${pad}  `))
		out.push(`${pad}}`)
	}
	closeTo(0)
	return `${out.join('\n')}\n`
}
