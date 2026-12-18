// Um import dinâmico por tema: o Vite gera um CSS por tema, carregado sob demanda.
import { bootstrapTheme, darklyTheme, sketchyTheme } from '@arijs/bootswatch-next/hashed/names.js'

export const THEMES = {
	bootstrap: {
		class: bootstrapTheme,
		css: () => import('@arijs/bootswatch-next/hashed/themes/bootstrap.css'),
	},
	darkly: {
		class: darklyTheme,
		css: () => import('@arijs/bootswatch-next/hashed/themes/darkly.css'),
	},
	sketchy: {
		class: sketchyTheme,
		css: () => import('@arijs/bootswatch-next/hashed/themes/sketchy.css'),
	},
}
