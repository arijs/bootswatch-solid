/**
 * Plugin Vite: no build, enxuga o CSS do pacote para as classes que o app usa.
 *
 *   import { bootswatch } from '@arijs/bootswatch-scoped/vite'
 *   plugins: [bootswatch({ variant: 'hashed' })]
 *
 * O app importa os nomes (`import { btn } from '…/hashed/names'`) e o CSS
 * (`import '…/hashed/base/all.css'`, `import('…/hashed/themes/darkly.css')`). O sinal
 * de uso é o próprio bundle: o que o tree-shaking deixou nos chunks JS (e no HTML) é
 * o que está em uso. Cada CSS do bundle perde as regras do pacote que essas classes
 * não podem ativar; o CSS do app não é tocado.
 *
 * Em `vite dev` não faz nada: serve o CSS inteiro. Sem o plugin o build também
 * funciona, só maior — é otimização, não correção.
 *
 * O nome do arquivo acompanha o conteúdo enxuto. O Vite dá o hash do nome pelo CSS
 * inteiro, que não muda quando o app passa a usar uma classe nova; o navegador
 * seguiria com a cópia antiga em cache.
 */

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { createPurger } from '../src/purge.mjs'

const PACKAGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** 8 caracteres base64url do SHA-256 do conteúdo (o tamanho do hash do Vite). */
const contentHash = (source) => createHash('sha256').update(source).digest('base64url').slice(0, 8)

/** Troca o hash do nome (`nome-<hash>.css`) pelo do conteúdo; `null` se o nome não tem hash. */
function renameByContent(file, source) {
	const m = /^(.*-)[\w-]{8}(\.css)$/.exec(file)
	return m ? `${m[1]}${contentHash(source)}${m[2]}` : null
}

const replaceNames = (text, renames) =>
	renames.reduce((out, [from, to]) => out.split(from).join(to), text)

/**
 * @param {object} [options]
 * @param {'hashed' | 'scope'} [options.variant]  variante pré-compilada em uso
 * @param {object | string} [options.names]  para um CSS gerado por você: o objeto
 *   `names` do build, ou o caminho do `names.json`. Tem precedência sobre `variant`.
 * @param {string[]} [options.safelist]  classes montadas em tempo de execução (nome de
 *   origem ou final): ficam sempre
 * @param {boolean} [options.disabled]  desliga (serve o CSS inteiro)
 */
export function bootswatch({ variant = 'hashed', names, safelist = [], disabled = false } = {}) {
	let purger = null
	return {
		name: '@arijs/bootswatch-scoped:purge',
		apply: 'build',
		buildStart() {
			if (disabled) return
			const file =
				typeof names === 'string'
					? names
					: path.join(PACKAGE, 'dist', variant, 'names.json')
			const loaded =
				names && typeof names === 'object' ? names : JSON.parse(readFileSync(file, 'utf8'))
			purger = createPurger(loaded, { safelist })
		},
		// `post`: depois de o Vite preencher os nomes dos CSS nos chunks
		// (`__vite__mapDeps`) e no index.html, que aqui são trocados pelos novos.
		generateBundle: {
			order: 'post',
			handler(_options, bundle) {
				if (!purger) return
				const texts = []
				const sheets = []
				for (const [file, item] of Object.entries(bundle)) {
					if (item.type === 'chunk') texts.push(item.code)
					else if (file.endsWith('.css')) sheets.push([file, String(item.source)])
					else if (file.endsWith('.html')) texts.push(String(item.source))
				}
				if (sheets.length === 0) return
				const used = purger.scan(texts)
				const purged = purger.purge(
					sheets.map(([, css]) => css),
					used,
					{ references: texts.join('\n') },
				)

				let before = 0
				let after = 0
				const renames = []
				sheets.forEach(([file, css], i) => {
					before += css.length
					after += purged[i].length
					if (purged[i] === css) return
					const item = bundle[file]
					const to = renameByContent(file, purged[i])
					if (!to || to === file) {
						item.source = purged[i]
						return
					}
					// O Rolldown não aceita entrada nova atribuída ao `bundle`: emite.
					delete bundle[file]
					this.emitFile({
						type: 'asset',
						fileName: to,
						source: purged[i],
						name: item.names?.[0] ?? item.name,
						originalFileName: item.originalFileNames?.[0] ?? item.originalFileName,
					})
					renames.push([file, to])
				})
				if (renames.length) {
					const map = new Map(renames)
					for (const item of Object.values(bundle)) {
						if (item.type === 'chunk') {
							item.code = replaceNames(item.code, renames)
							const css = item.viteMetadata?.importedCss
							if (css) for (const [from, to] of map) if (css.delete(from)) css.add(to)
						} else if (
							item.fileName.endsWith('.html') &&
							typeof item.source === 'string'
						) {
							item.source = replaceNames(item.source, renames)
						}
					}
				}
				const kb = (n) => `${(n / 1024).toFixed(0)} KB`
				this.info?.(
					`bootswatch: CSS ${kb(before)} → ${kb(after)} (${used.size} classes em uso)`,
				)
			},
		},
	}
}

export default bootswatch
