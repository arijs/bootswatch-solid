import type { Accessor, JSX } from 'solid-js'

type ClassArg = string | false | null | undefined

/** O que o provider precisa de `names.js`. */
export interface BootswatchNames {
	scope: 'native' | 'stamped'
	stamp: string | null
	vars: string
}

export interface Bootswatch {
	/** Classe do tema ativo (reativo). */
	theme: Accessor<string>
	/** Classes de um elemento estilizado. Carimbado: carimbo + tema na frente. */
	cx: (...classes: ClassArg[]) => string
	/** Classes da raiz do tema: (carimbo) + tema + `vars` + as que vierem (`body`). */
	root: (...classes: ClassArg[]) => string
}

export function BootswatchProvider(props: {
	names: BootswatchNames
	/** Classe do tema (`darklyTheme`), fixa ou accessor. */
	theme: string | Accessor<string>
	children: JSX.Element
}): JSX.Element

export function useBootswatch(): Bootswatch
