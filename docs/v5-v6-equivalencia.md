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
| `btnDark`, `btnLight` | não há `theme-dark`/`theme-light`; candidatos: `btn-solid theme-inverse`, `btn-subtle theme-secondary` | decidir |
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
