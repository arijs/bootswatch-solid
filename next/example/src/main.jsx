import '@arijs/bootswatch-scoped/hashed/base/all.css'

import * as C from '@arijs/bootswatch-scoped/hashed/names'
import { BootswatchProvider, useBootswatch } from '@arijs/bootswatch-scoped/solid'
import { render } from '@solidjs/web'
import { createSignal, For } from 'solid-js'

import { THEMES } from './themes.js'

const NAMES = { scope: C.scope, stamp: C.stamp, vars: C.vars }

/** Um bloco com um pouco de tudo: tipografia, botões, formulário, card, utilitários. */
function Sample(props) {
	const { cx } = useBootswatch()
	return (
		<div class={cx(C.container, C.py3)}>
			<h1 class={cx(C.elH1)}>{props.title}</h1>
			<p class={cx(C.elP, C.lead)}>
				Texto com{' '}
				<a class={cx(C.elA)} href="#x">
					um link
				</a>{' '}
				e <code class={cx(C.elCode)}>código</code>.
			</p>
			<div class={cx(C.dFlex, C.gap2, C.mb3)}>
				<button type="button" class={cx(C.elButton, C.btnSolid, C.themePrimary)}>
					Primário
				</button>
				<button type="button" class={cx(C.elButton, C.btnOutline, C.themeSecondary)}>
					Secundário
				</button>
				<button type="button" class={cx(C.elButton, C.btnSubtle, C.themeDanger, C.btnLg)}>
					Perigo
				</button>
			</div>
			<div class={cx(C.alert, C.themeWarning)} role="alert">
				Um aviso.
			</div>
			<div class={cx(C.card, C.mb3)}>
				<div class={cx(C.cardHeader)}>Cabeçalho</div>
				<div class={cx(C.cardBody)}>
					<label class={cx(C.elLabel, C.formLabel)} for={`${props.id}-nome`}>
						Nome
					</label>
					<input
						id={`${props.id}-nome`}
						class={cx(C.elInput, C.formControl, C.mb3)}
						placeholder="Fulano"
					/>
					<select class={cx(C.elSelect, C.formControl)}>
						<option class={cx(C.elOption)}>Um</option>
						<option class={cx(C.elOption)}>Dois</option>
					</select>
				</div>
			</div>
			<div class={cx(C.row)}>
				<div class={cx(C.col12, C.mdCol6)}>
					<span class={cx(C.badge, C.themeSuccess)}>selo</span>
				</div>
				<div class={cx(C.col12, C.mdCol6, C.textEnd)}>
					<span class={cx(C.spinnerBorder)} role="status" />
				</div>
			</div>
			{props.children}
		</div>
	)
}

function Root(props) {
	const { root } = useBootswatch()
	return (
		<div class={root(C.body)} data-bs-theme={props.mode} data-root={props.name}>
			{props.children}
		</div>
	)
}

function App() {
	const [theme, setTheme] = createSignal('bootstrap')
	const [mode, setMode] = createSignal('light')
	const [ready, setReady] = createSignal(false)
	const choose = async (name) => {
		await THEMES[name].css()
		setTheme(name)
		setReady(true)
	}
	// O tema interno é fixo: mostra um tema dentro do outro.
	Promise.all([choose('bootstrap'), THEMES.sketchy.css()])

	return (
		<BootswatchProvider names={NAMES} theme={() => THEMES[theme()].class}>
			<Root mode={mode()} name="outer">
				<Sample title="Tema de fora" id="outer">
					<Controls
						theme={theme()}
						mode={mode()}
						ready={ready()}
						choose={choose}
						setMode={setMode}
					/>
					<BootswatchProvider names={NAMES} theme={THEMES.sketchy.class}>
						<Root mode="light" name="inner">
							<Sample title="Tema de dentro (sketchy)" id="inner" />
						</Root>
					</BootswatchProvider>
				</Sample>
			</Root>
		</BootswatchProvider>
	)
}

function Controls(props) {
	const { cx } = useBootswatch()
	return (
		<div
			class={cx(C.dFlex, C.gap2, C.my3)}
			data-ready={props.ready ? '' : undefined}
			data-theme={props.theme}
		>
			<For each={Object.keys(THEMES)}>
				{(name) => (
					<button
						type="button"
						data-choose={name}
						class={cx(C.elButton, C.btnSolid, C.btnSm, C.themeSecondary)}
						onClick={() => props.choose(name)}
					>
						{name}
					</button>
				)}
			</For>
			<button
				type="button"
				data-mode
				class={cx(C.elButton, C.btnOutline, C.btnSm, C.themeSecondary)}
				onClick={() => props.setMode(props.mode === 'light' ? 'dark' : 'light')}
			>
				{props.mode === 'light' ? 'escuro' : 'claro'}
			</button>
		</div>
	)
}

render(() => <App />, document.getElementById('app'))
