/**
 * Elo reativo entre o app Solid e o CSS do pacote. NÃO são componentes de UI: é só
 * o tema ativo em contexto e o `cx` que monta a lista de classes de cada elemento.
 *
 *   import { scope, stamp, vars, body, darklyTheme, elButton, btnSolid } from '…/hashed/names.js'
 *
 *   <BootswatchProvider names={{ scope, stamp, vars }} theme={darklyTheme}>
 *     {(() => {
 *       const { root, cx } = useBootswatch()
 *       return <div class={root(body)}><button class={cx(elButton, btnSolid)}>ok</button></div>
 *     })()}
 *   </BootswatchProvider>
 *
 * No modo carimbado (`scope === 'stamped'`), todo elemento estilizado leva o carimbo
 * e a classe do tema: o `cx` põe os dois na frente. No modo nativo (`@scope`) o `cx`
 * só junta as classes; um elemento sem classe nenhuma do pacote leva `stamp` à mão.
 * A classe de elemento (`elButton`) vem primeiro entre as do chamador.
 *
 * O provider não carrega o CSS do tema nem guarda a escolha: isso é do app.
 */

import { createComponent, createContext, useContext } from 'solid-js'

const join = (list) => list.filter(Boolean).join(' ')

const EMPTY = {
	theme: () => '',
	cx: (...classes) => join(classes),
	root: (...classes) => join(classes),
}

const BootswatchContext = createContext(EMPTY)

export function BootswatchProvider(props) {
	// Função = accessor do app; valor = lido de `props` a cada chamada (props são reativas).
	const theme = () => (typeof props.theme === 'function' ? props.theme() : props.theme)
	const stamped = () => props.names.scope === 'stamped'
	const value = {
		theme,
		cx: (...classes) =>
			stamped() ? join([props.names.stamp, theme(), ...classes]) : join(classes),
		root: (...classes) =>
			join([stamped() && props.names.stamp, theme(), props.names.vars, ...classes]),
	}
	// Sem JSX: o arquivo roda em qualquer consumidor sem o transform do Solid.
	// Solid 2: o próprio contexto é o provider; 1.x: `.Provider`.
	return createComponent(BootswatchContext.Provider ?? BootswatchContext, {
		value,
		get children() {
			return props.children
		},
	})
}

export function useBootswatch() {
	return useContext(BootswatchContext)
}
