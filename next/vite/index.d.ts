import type { Plugin } from 'vite'

export interface BootswatchOptions {
	/** Variante pré-compilada em uso. Padrão: `hashed`. */
	variant?: 'hashed' | 'scope'
	/** Para um CSS gerado por você: o objeto `names` do build, ou o caminho do `names.json`. */
	names?: object | string
	/** Classes montadas em tempo de execução (nome de origem ou final): ficam sempre. */
	safelist?: string[]
	/** Desliga (serve o CSS inteiro). */
	disabled?: boolean
}

export function bootswatch(options?: BootswatchOptions): Plugin
export default bootswatch
