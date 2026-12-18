/**
 * Nomes de saída: classes, custom properties e keyframes.
 *
 *   nome final da classe = prefix + (classHash ? classHash(nome, ctx) : nome)
 *
 * `classHash`/`varHash` aceitam `false` (mantém o nome do Bootstrap), `true`
 * (função padrão) ou uma função própria `(nome, ctx) => string`, com
 * `ctx.kind` ∈ 'class' | 'scope' | 'keyframes' | 'var'.
 *
 * A função tem de ser determinística e NÃO pode depender do tema: a mesma classe
 * precisa ter o mesmo nome nos 27 temas, senão trocar de tema exigiria trocar a
 * marcação. Colisões (dois nomes de origem → mesmo nome final) derrubam a geração.
 */

import { createHash } from 'node:crypto'

const BS_VAR = /^--bs-/

/**
 * Hash padrão: depende só do tipo e do nome, então é estável entre versões
 * (tirar ou acrescentar uma classe não muda o hash das outras). Começa sempre
 * por letra, para valer como identificador CSS mesmo sem prefixo.
 */
export function defaultHash(name, { kind }) {
	const digest = createHash('sha1').update(`${kind}:${name}`).digest()
	const n = BigInt(`0x${digest.subarray(0, 8).toString('hex')}`)
		.toString(36)
		.slice(0, 6)
	return `b${n}`
}

const resolveHash = (h) => (h === true ? defaultHash : h || null)

export function createNamer({
	prefix = '',
	classHash = false,
	varPrefix = 'bs-',
	varHash = false,
} = {}) {
	const hashClass = resolveHash(classHash)
	const hashVar = resolveHash(varHash)
	const maps = { class: new Map(), keyframes: new Map(), var: new Map() }
	const taken = { class: new Map(), keyframes: new Map(), var: new Map() }

	function resolve(space, source, make) {
		let out = maps[space].get(source)
		if (out !== undefined) return out
		out = make()
		if (typeof out !== 'string' || out === '')
			throw new Error(`nome inválido para ${space} "${source}": ${JSON.stringify(out)}`)
		const clash = taken[space].get(out)
		if (clash !== undefined && clash !== source)
			throw new Error(`colisão de nomes (${space}): "${source}" e "${clash}" → "${out}"`)
		maps[space].set(source, out)
		taken[space].set(out, source)
		return out
	}

	const named = (name, kind) => prefix + (hashClass ? hashClass(name, { kind }) : name)

	return {
		/** Classe do Bootstrap (`btn`, `md:drawer`) → nome final. */
		cls: (name) => resolve('class', name, () => named(name, 'class')),
		/** Classes do próprio pacote (raiz e scope de tema); dividem o espaço das classes. */
		scope: (name) => resolve('class', name, () => named(name, 'scope')),
		keyframes: (name) => resolve('keyframes', name, () => named(name, 'keyframes')),
		/** `--bs-x` → `--<varPrefix><x ou hash>`. Qualquer outra custom property fica como está. */
		cssVar: (name) =>
			BS_VAR.test(name)
				? resolve('var', name, () => {
						const bare = name.replace(BS_VAR, '')
						return `--${varPrefix}${hashVar ? hashVar(bare, { kind: 'var' }) : bare}`
					})
				: name,
		maps,
	}
}

/** `md:drawer` → `mdDrawer`, `2xl:w-50` → `_2xlW50`. */
export function toIdentifier(name) {
	const id = name
		.replace(/[^A-Za-z0-9]+([A-Za-z0-9])?/g, (_, c) => (c ? c.toUpperCase() : ''))
		.replace(/^[A-Z]/, (c) => c.toLowerCase())
	return /^[0-9]/.test(id) ? `_${id}` : id
}
