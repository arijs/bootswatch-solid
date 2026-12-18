#!/usr/bin/env node
/**
 * Confere o pacote como ele sai no npm: `npm pack`, instala o tarball numa cópia do
 * app de exemplo (fora do repositório) e roda ali:
 *
 *   - a API do gerador e os nomes, importados pelo nome do pacote;
 *   - a CLI (`bootswatch-scoped`) fazendo um build com prefixo e hash;
 *   - o teste do plugin (`test/plugin.mjs`) contra o pacote instalado.
 *
 *   node test/pack.mjs
 */

import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const PACKAGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const run = (cmd, args, cwd, stdio = 'pipe') =>
	execFileSync(cmd, args, { cwd, stdio, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

let failed = 0
const check = (label, ok, detail = '') => {
	if (!ok) failed++
	console.log(`${ok ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

const work = mkdtempSync(path.join(tmpdir(), 'bsw-pack-'))
try {
	// O `prepack` (o build) escreve antes; o JSON do `npm pack` é o que vem a partir de `[`.
	const output = run('npm', ['pack', '--json', '--pack-destination', work], PACKAGE)
	const [packed] = JSON.parse(output.slice(output.search(/^\[/m)))
	const tarball = path.join(work, packed.filename)
	const mb = (n) => `${(n / 1048576).toFixed(1)} MB`
	const files = packed.files.map((f) => f.path)
	check(
		`npm pack: ${packed.filename}, ${mb(packed.size)} (${mb(packed.unpackedSize)} aberto), ${files.length} arquivos`,
		files.includes('dist/hashed/names.js') &&
			files.includes('dist/scope/base/all.css') &&
			files.includes('vite/index.mjs') &&
			files.includes('solid/index.js'),
	)
	check(
		'o tarball não leva testes, exemplo nem node_modules',
		!files.some((f) => /^(test|example|node_modules)\//.test(f)),
	)

	const app = path.join(work, 'app')
	cpSync(path.join(PACKAGE, 'example'), app, {
		recursive: true,
		filter: (src) =>
			!/[\\/](node_modules|dist)$/.test(src) && !src.endsWith('package-lock.json'),
	})
	const manifest = JSON.parse(readFileSync(path.join(app, 'package.json'), 'utf8'))
	manifest.dependencies['@arijs/bootswatch-scoped'] = `file:${tarball}`
	// Para a CLI gerar um build próprio: os CSS de origem vêm do projeto.
	manifest.devDependencies.bootstrap = '6.0.0-alpha.2'
	manifest.devDependencies.bootswatch = '6.0.0-alpha.2'
	writeFileSync(path.join(app, 'package.json'), JSON.stringify(manifest, null, '\t'))
	run('npm', ['install', '--no-audit', '--no-fund'], app)

	writeFileSync(
		path.join(app, 'api.mjs'),
		`import { createGenerator, emitRules, createPurger } from '@arijs/bootswatch-scoped'
import { bootswatch } from '@arijs/bootswatch-scoped/vite'
import * as names from '@arijs/bootswatch-scoped/hashed/names'
import * as buttons from '@arijs/bootswatch-scoped/scope/names/buttons/button'
import { $btnBg } from '@arijs/bootswatch-scoped/hashed/names/vars'
console.log(JSON.stringify({
	api: [createGenerator, emitRules, createPurger, bootswatch].every((f) => typeof f === 'function'),
	scope: names.scope, themes: names.themeClasses.length, btn: buttons.btnSolid, v: $btnBg,
}))
`,
	)
	const api = JSON.parse(run('node', ['api.mjs'], app))
	check(
		'API, plugin e nomes importam pelo nome do pacote',
		api.api &&
			api.scope === 'stamped' &&
			api.themes === 28 &&
			api.btn === 'btn-solid' &&
			api.v.startsWith('--'),
		JSON.stringify(api),
	)

	run(
		path.join(app, 'node_modules', '.bin', 'bootswatch-scoped'),
		[
			'--out=meu-css',
			'--theme=bootstrap,darkly',
			'--scope=stamped',
			'--prefix=x-',
			'--class-hash',
		],
		app,
	)
	const custom = JSON.parse(readFileSync(path.join(app, 'meu-css', 'names.json'), 'utf8'))
	check(
		'CLI: build próprio (carimbado, prefixo x-, hash) com 2 temas',
		existsSync(path.join(app, 'meu-css', 'base', 'all.css')) &&
			Object.keys(custom.themes).length === 2 &&
			custom.classes.btn.startsWith('x-') &&
			custom.classes.btn !== 'x-btn',
		`btn → ${custom.classes.btn}`,
	)

	try {
		run(
			'node',
			[path.join(PACKAGE, 'test', 'plugin.mjs'), `--example=${app}`],
			PACKAGE,
			'inherit',
		)
		check('teste do plugin contra o pacote instalado', true)
	} catch {
		check('teste do plugin contra o pacote instalado', false)
	}
} finally {
	rmSync(work, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)
