#!/usr/bin/env node
/**
 * Spike: gera o CSS por família de cada tema DIRETO do `screenshots/{tema}/bootstrap.css`,
 * sem `.css.ts` e sem vanilla-extract.
 *
 *   node scripts/css-direct/build.mjs --theme=bootstrap
 *   node scripts/css-direct/build.mjs --all-themes [--out=dist-direct]
 *
 * Saída:
 *   <out>/themes/<tema>/<família>.css   regras `.scope.contract`, na ordem da fonte
 *   <out>/contract.json                 { classes, vars }: símbolo → nome hasheado
 */

import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

import { buildContractRegistry } from '../generate-ve-theme/contract-registry.mjs'
import { emitLiteralStyles, irFamily } from '../generate-ve-literal/emit.mjs'
import { buildFamilyTable } from '../generate-ve-literal/family-table.mjs'
import { ALL_THEMES } from '../generate-ve-literal/registry.mjs'
import { createNamer, renderCss } from './backend.mjs'

export async function buildDirect({ themes, out }) {
	const [varRegistry, table] = await Promise.all([buildContractRegistry(), buildFamilyTable()])
	const cssVarToSymbol = (cssVar) => varRegistry.cssVarToSymbol.get(cssVar) ?? null
	const namer = createNamer()
	const stats = []

	for (const theme of themes) {
		const t0 = performance.now()
		const { ir, scopeVarName } = await emitLiteralStyles(theme, { dryRun: true })
		const byFamily = new Map()
		for (const item of ir) {
			const family = irFamily(item, scopeVarName, table)
			if (!byFamily.has(family)) byFamily.set(family, [])
			byFamily.get(family).push(item)
		}
		const dir = path.join(out, 'themes', theme)
		await mkdir(dir, { recursive: true })
		let bytes = 0
		for (const [family, items] of byFamily) {
			const css = renderCss(items, { cssVarToSymbol, namer })
			bytes += Buffer.byteLength(css)
			await writeFile(path.join(dir, `${family.split('/').pop()}.css`), css)
		}
		stats.push({
			theme,
			rules: ir.length,
			families: byFamily.size,
			kb: bytes / 1024,
			ms: performance.now() - t0,
		})
	}

	const manifest = namer.manifest()
	await writeFile(path.join(out, 'contract.json'), `${JSON.stringify(manifest, null, '\t')}\n`)
	return { stats, manifest }
}

async function main() {
	const args = process.argv.slice(2)
	const arg = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
	const themes = args.includes('--all-themes') ? ALL_THEMES : [arg('theme') ?? 'bootstrap']
	const out = path.resolve(arg('out') ?? 'dist-direct')
	await rm(out, { recursive: true, force: true })

	const t0 = performance.now()
	const { stats, manifest } = await buildDirect({ themes, out })
	for (const s of stats) {
		console.log(
			`${s.theme.padEnd(12)} ${String(s.rules).padStart(5)} regras  ${String(s.families).padStart(2)} famílias  ${s.kb.toFixed(1).padStart(7)} KB  ${s.ms.toFixed(0).padStart(5)} ms`,
		)
	}
	console.log(
		`\n${themes.length} tema(s) em ${((performance.now() - t0) / 1000).toFixed(2)} s — ` +
			`${Object.keys(manifest.classes).length} classes, ${Object.keys(manifest.vars).length} vars → ${path.relative(process.cwd(), out)}/`,
	)
}

if (process.argv[1]?.endsWith('build.mjs')) {
	main().catch((e) => {
		console.error(e)
		process.exit(1)
	})
}
