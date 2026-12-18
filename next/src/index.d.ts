export type HashFn = (name: string, info: { kind: 'class' | 'var' | 'keyframes' | 'scope' }) => string

export interface GeneratorOptions {
	/** `native`: `@scope`. `stamped`: carimbo + classe do tema em cada elemento. */
	scope?: 'native' | 'stamped'
	/** Prefixo das classes. */
	prefix?: string
	/** `true`: hash padrão; função: a sua. */
	classHash?: boolean | HashFn
	/** Prefixo das custom properties (padrão `bs-`). */
	varPrefix?: string
	varHash?: boolean | HashFn
	/** Prefixo das classes do pacote (`bsw`, `bsw-vars`, `bsw-<tema>`). */
	rootName?: string
	/** Isola temas aninhados (padrão `true`). */
	isolate?: boolean
	/** Nenhum estilo implícito: tag vira classe de elemento (padrão `true`). */
	explicit?: boolean
	/** Classes que nenhum CSS declara mas precisam de nome final. */
	extraClasses?: string[]
}

export interface Names {
	scope: 'native' | 'stamped'
	explicit: boolean
	root: { vars: string; body: string }
	stamp: string | null
	themes: Record<string, string>
	elements: Record<string, string>
	classes: Record<string, string>
	vars: Record<string, string>
	keyframes: Record<string, string>
}

export interface RulesManifest {
	header: string[]
	chains: string[][]
	names: string[]
	rules: { in: number; css: string; f?: number; kf?: string; prop?: string; need?: (number | number[])[][] }[]
	families?: string[]
}

export interface BuildResult {
	/** caminho → CSS (`base/all.css`, `base/<família>.css`, `themes/<tema>.css`). */
	files: Map<string, string>
	names: Names
	manifest: {
		scope: string
		layerOrder: string
		order: string[]
		families: Record<string, { file: string; bytes: number; layers: string[]; classes: string[] }>
		groups: Record<string, { file: string; bytes: number; families: string[] }>
		themes: Record<string, { file: string; bytes: number; imports: string[] }>
	}
	rules: { base: RulesManifest; themes: Map<string, RulesManifest> }
	stats: unknown
}

export function createGenerator(options?: GeneratorOptions): {
	scope: 'native' | 'stamped'
	build(input: {
		/** tema → CSS compilado; o primeiro é a referência da base. */
		sources: Map<string, string>
		/** posição no CSS de referência → arquivo Sass de origem. */
		sourceAt?: (position: { line: number; column: number }) => string | null
	}): BuildResult
}

/** Módulos ES dos nomes: caminho → conteúdo (`names.js`, `names.d.ts`, `names/<família>.js`…). */
export function namesModules(names: Names, manifest: BuildResult['manifest']): Map<string, string>

export function emitRules(
	manifest: RulesManifest,
	used: Iterable<string>,
	options?: { families?: string[]; references?: string },
): { css: string; rules: number; total: number }

export function resolveUsed(names: Names, list: Iterable<string>): { used: Set<string>; unknown: string[] }

export function createPurger(
	names: Names,
	options?: { safelist?: Iterable<string> },
): {
	scan(texts: Iterable<string>): Set<string>
	purge(sheets: string[], used: Set<string>, options?: { references?: string }): string[]
}

export function defaultHash(name: string, info: { kind: string }): string
export function toIdentifier(name: string): string
export const RESERVED_WORDS: Set<string>
