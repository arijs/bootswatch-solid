# Equivalência 0.2.x (Bootstrap 5) → 0.3 (Bootstrap 6) — nomes que o DDSOFT usa

Rascunho. Ponto de partida: os 212 nomes que `ddsoft-online/frontend/src/ui/contract.ts`
re-exporta de `@arijs/bootswatch-ve` 0.2.x, comparados com `next/dist/hashed/names.js`.

- **123 existem com o mesmo identificador** no v6 (`btn`, `card`, `formControl`, `dFlex`, `mb3`…).
  Mesmo nome não garante mesmo visual: o Bootstrap 6 redesenhou os componentes.
- **89 não têm equivalente direto** e estão abaixo.

Legenda da coluna "tipo":

- **troca** — só muda o nome (ou vira duas classes); conferido no CSS do v6.
- **marcação** — muda o HTML, não só a classe.
- **decidir** — não há equivalente único; precisa de escolha visual.

Nada aqui foi testado no DDSOFT. A coluna v6 traz o nome de origem; em `names.js` o
identificador é o camelCase (`btn-solid` → `btnSolid`, `md:d-flex` → `mdDFlex`).

## Cor: o `theme-*` substitui as variantes por componente

No v6 a cor não está mais no nome do componente. `theme-primary` (…`secondary`, `success`,
`danger`, `warning`, `info`, `accent`, `inverse`) define as variáveis `--bs-theme-*`, e o
componente as lê. Vale para botão, alerta, badge, item de lista, tabela, check, radio, switch.

| 0.2.x | v6 | tipo |
|---|---|---|
| `btnPrimary`, `btnSecondary`, `btnSuccess`, `btnDanger`, `btnWarning`, `btnInfo` | `btn-solid` + `theme-<cor>` | troca |
| `btnOutlinePrimary`, `btnOutlineSecondary`, `btnOutlineDanger` | `btn-outline` + `theme-<cor>` | troca |
| `btnLight` | `btn-outline` + `theme-secondary` (decidido; ver "caso a caso") | troca |
| `btnDark` | sem uso no DDSOFT; sai | remover |
| `alertPrimary`, `alertSecondary`, `alertSuccess`, `alertDanger`, `alertWarning`, `alertInfo` | `alert` + `theme-<cor>` | troca |
| `listGroupItemSecondary`, `…Success`, `…Danger`, `…Warning` | `list-group-item` + `theme-<cor>` | troca |
| `tableSuccess`, `tableDanger`, `tableWarning` | `theme-<cor>` na linha/célula (a tabela lê `--bs-theme-bg-subtle`) | troca, conferir visual |
| `textBgPrimary`, `…Secondary`, `…Success`, `…Danger`, `…Warning`, `…Info` | `bg-<cor>` + `fg-contrast-<cor>` | troca, conferir visual |
| `textDanger` (e demais `text-<cor>`) | `fg-<cor>` | troca |

## Componentes renomeados

| 0.2.x | v6 | tipo |
|---|---|---|
| `modal`, `modalDialog`, `modalContent` | um `<dialog class="dialog">` só | marcação |
| `modalHeader`, `modalTitle`, `modalBody`, `modalFooter` | `dialog-header`, `dialog-title`, `dialog-body`, `dialog-footer` | troca |
| `modalLg` | `dialog-lg` | troca |
| `modalDialogScrollable` | `dialog-scrollable` | troca |
| `modalDialogCentered` | sem classe equivalente no CSS do v6 | decidir |
| `modalBackdrop` | `::backdrop` nativo do `<dialog>`; não há elemento | marcação |
| `dropdown`, `dropdownMenu` | `menu` | marcação |
| `dropdownItem`, `dropdownDivider` | `menu-item`, `menu-divider` | troca |
| `dropdownMenuEnd` | sem classe; o posicionamento é do runtime JS | marcação |
| `dropdownToggle`, `dropdownToggleSplit` | sem classe equivalente | decidir |
| `formCheck`, `formCheckInput`, `formCheckLabel` | `check` (e `radio`); a marcação do v6 é outra | marcação |
| `formSwitch` | `switch` | marcação |
| `formSelect`, `formSelectSm` | `form-control` (+ `form-control-sm`) no `<select>` | troca |
| `navbarExpandLg` | `lg:navbar-expand` | troca |
| `navbarCollapse` | sem classe; no v6 a navbar recolhe num drawer (`drawer-body`) | marcação |
| `cardTitle`, `cardText` | sem classe no v6 | decidir |

## Utilitários

| 0.2.x | v6 | tipo |
|---|---|---|
| `dMdBlock`, `dMdFlex`, `dMdNone` | `md:d-block`, `md:d-flex`, `md:d-none` (`mdDBlock`…) | troca |
| `fs2`, `fs3`, `fs5`, `fs6` | escala nova: `fs-xs` (0,75rem) … `fs-6xl`; `text-*` = tamanho + altura de linha | decidir (por tamanho) |
| `display4` | sem `display-*`; candidatos: `text-4xl`, `text-5xl` | decidir |

## Custom properties

No v6 as variáveis saem de `names.js`/`names/vars.js` como o NOME (`$linkColor` →
`--…`), não mais como `var(--…)` pronto. `varName()` do DDSOFT deixa de ser necessário.

| 0.2.x | v6 | tipo |
|---|---|---|
| `varBsLinkColor`, `varBsProgressBarBg`, `varBsProgressBg`, `varBsProgressHeight`, `varBsBtnColor`, `varBsBtnBorderColor` | `$linkColor`, `$progressBarBg`, `$progressBg`, `$progressHeight`, `$btnColor`, `$btnBorderColor` | troca |
| `varBsPrimary`, `varBsSecondary`, `varBsSuccess`, `varBsDanger`, `varBsWarning`, `varBsInfo` | não há `--bs-<cor>`; a cor virou família: `--bs-<cor>-base`, `-bg`, `-fg`, `-border`, `-contrast`… | decidir (qual papel) |
| `varBsBodyColor`, `varBsSecondaryColor` | não existem; candidatos: `--bs-fg-body`, `--bs-fg-2`…`-4` | decidir |

## Próprios do pacote

| 0.2.x | v6 | tipo |
|---|---|---|
| `bodyFrame`, `bodyText` | `body` (na raiz do tema, junto de `vars`) | troca |
| `elDiv` | não existe: o Bootstrap não tem regra para `div` | remover |
| `link` | `el-a` (`elA`) no `<a>` | troca |
| scope do tema (`<tema>Scope`) | `<tema>Theme`; o `cx` do provider põe carimbo + tema | troca |

## O que a tabela não cobre

- Os 123 nomes iguais ainda pedem conferência visual, tela a tela.
- Estados via JS (dialog aberto, menu, drawer da navbar) dependem do runtime JS do v6.
- Seletores de tag: todo `<button>`, `<a>`, `<input>`, `<h1>`… estilizado precisa da classe de
  elemento (`elButton`…). O 0.2.x já funcionava assim; os nomes `el*` continuam.

## Os itens "decidir", caso a caso no DDSOFT

Levantado em `ddsoft-online/frontend/src` (commit `f64d3a5`), procurando cada `C.<nome>`.
São 85 usos; quase todos passam por um componente central ou repetem o mesmo padrão.

| nome | usos | onde | proposta | pendente |
|---|---|---|---|---|
| `fs2`, `fs3`, `fs5`, `fs6` | 4, 4, 9, 1 | valores em destaque (Cobranças, Backup, portal) | `fs-2xl`, `fs-xl`, `fs-lg`, `fs-md`: mesmos tamanhos máximos (2 / 1,75 / 1,25 / 1 rem) | nada |
| `display4` | 1 | o "404" de `NotFound.tsx` | `fs-5xl` (3–4 rem; o v5 era 3,5 rem) | nada |
| `modalDialogCentered` | 1 | `components/Modal.tsx` | tirar: o `.dialog` do v6 tem `margin: auto`, já centraliza | conferir no navegador |
| `cardTitle`, `cardText` | 2, 1 | `components/Card.tsx` e um `<h5>` em `PlataformaSql.tsx` | `mb-2` no título; `cardText` sai (só zerava a margem do último filho) | conferir no navegador |
| `btnDark` | 1 | só a entrada `dark` do mapa em `components/Button.tsx`; nenhuma tela usa | tirar a variante | nada |
| `btnLight` | 40 | sempre o mesmo papel: ação secundária discreta (Subir/Descer, Alterar, Remover, links de navegação) | **decidido (18/12/2026): `btn-outline` + `theme-secondary`**. O `btn-subtle` passa impressão de desabilitado. Os 7 com `is-perigo` e o 1 com `mip-perigo` viram `btn-outline` + `theme-danger`, e o CSS de perigo desses botões sai | nada |
| `dropdownToggle` | 3 | `layout/Dropdown.tsx`, `BotaoGerarSenha.tsx`, `Cobrancas.tsx` | o v6 não desenha a seta; pôr a seta na marcação, dentro de `Dropdown.tsx` | qual seta (caractere ou ícone) |
| `dropdownToggleSplit` | 2 | `BotaoGerarSenha.tsx`, `RegistroDeCampo.tsx` | a classe `menu-toggle-split` existe no v6 só como gancho do `input-group`; resolver junto com a seta | depende do runtime JS do menu |
| `varBsPrimary`, `…Secondary`, `…Success`, `…Danger`, `…Warning`, `…Info` | 12 | 6 são os apelidos `--app-<cor>` de `ThemeProvider.tsx`; os outros 6 são cor de barra/indicador em `Backup.tsx` e `PlataformaCadastros.tsx` | `--bs-<cor>-base`: é a cor única da paleta, como era o `--bs-<cor>` | conferir texto no modo escuro (ver abaixo) |
| `varBsBodyColor` | 3 | apelido `--app-body-color` e dois `style` | `--bs-fg-body` | nada |
| `varBsSecondaryColor` | 1 | apelido `--app-secondary-color` (5 usos, todos `color`) | `--bs-fg-2` | conferir o tom |

Sobre as cores: o CSS do app usa `--app-primary` 23 vezes como fundo, 19 como cor de texto e
24 como borda/contorno/sombra; `--app-danger`, 20 como texto e 10 como fundo. No v6, `-base` é
a mesma cor em claro e escuro, e `-fg` é a versão para texto, que muda com o modo. Trocar tudo
por `-base` reproduz o que há hoje; separar texto (`-fg`) de fundo (`-base`) é melhoria e pode
ficar para depois.

Resultado: sobra uma escolha visual (a seta do menu) e três conferências no navegador. O resto é troca mecânica.
