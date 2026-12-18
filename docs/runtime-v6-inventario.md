# Runtime JS do Bootstrap 6 — inventário e proposta de desenho

> **Implementado** (2026-12-18) em `arijs/bootstrap`, pasta `bootstrap-runtime/`, branch
> `claude/epic-fermi-s50nu8`; ver o README de lá e `docs/changelog/2026-12-18-runtime-v6.md`.
> A data API ficou explícita (`enableDataApi(raiz)`), como na seção 7.

Etapa 1 da tarefa "runtime JS do Bootstrap 6 para a nova arquitetura" (`next/`). Nada do runtime foi
escrito ainda: este documento lista o que no fonte do Bootstrap depende de nomes, de `document`/`body`
ou de inserção fora da árvore, e propõe o desenho. Espera aprovação antes da implementação.

## 1. Fonte do Bootstrap

- O pacote npm `bootstrap@6.0.0-alpha.2` **traz o fonte TypeScript** em `js/src/` (35 arquivos,
  12.944 linhas) e o exporta (`"./js/src/*": "./js/src/*"`). O transformador lê direto dele; não é
  preciso clonar o repositório do Bootstrap.
- `js/dist/chips.js` não tem fonte em `js/src` e não entra no `index`: é sobra de build do pacote. Fica
  de fora.
- Dependências do JS: `@floating-ui/dom ^1.8` (Tooltip, Popover, Menu, Combobox, Datepicker) e
  `vanilla-calendar-pro ^3.4` (Datepicker), ambas peer.

### Conferência do levantamento anterior

| afirmação | confere? |
|---|---|
| ~12.900 linhas, 19 componentes | sim: 12.944 linhas; 19 exports no `index.ts` |
| Modal → Dialog, Offcanvas → Drawer, Dropdown → Menu | sim |
| Novos: Combobox, Datepicker, NavOverflow, OtpInput, Range, Strength, Toggler | sim |
| 39 constantes `CLASS_NAME_*` | **não**: 50, em 16 arquivos |
| ~129 constantes de classe/seletor em 23 arquivos | **não**: 121 (50 `CLASS_NAME_*`, 69 `SELECTOR_*`/`NOT_SELECTOR_*`, 2 `PROPERTY_*`), em 21 arquivos |
| ~45 usos inline | **não**: 93 literais fora das constantes (apêndice B) |
| templates HTML em tooltip e popover | sim (`template` padrão); fora deles só `innerHTML` de conteúdo do usuário |
| Dialog e Drawer usam `<dialog>` nativo e `::backdrop` | sim |
| Tooltip/Popover inserem no `body` por padrão (`container: false`) | sim (`container: false` vira `document.body`) |
| Menu insere num contêiner | **não por padrão**: `container: false` deixa o menu onde está; só move com `container: true` (body) ou um elemento |
| o CSS do v6 não tem classes `.vc-` | sim: o calendário usa `[data-vc=…]` (77 seletores) |
| `[class*=btn-]` vira `:is(…)` | sim (README do gerador) |

Não citados antes e relevantes: o **popup do Datepicker** também vai para o `body` (ou para o
`<dialog>` aberto), o **NavOverflow** lê `--bs-breakpoint-*` no `<html>`, e o JS **não referencia
nenhum keyframe**.

## 2. Resumo por componente

Contagens de literais que carregam nome (constantes + uso direto). Detalhe nos apêndices A e B.

| componente | constantes | inline | criados pelo JS | `document`/`body` | fora da árvore | manual |
|---|---|---|---|---|---|---|
| Alert | 2 | — | — | — | — | — |
| Button | 2 | — | — | — | — | — |
| Carousel | 18 | 2 (+3 vars) | clones (`cloneNode`) | — | — | — |
| Collapse | 5 | — | — | — | — | — |
| Combobox | 10 | 29 | 8 (`menu`, `menu-item`, chips, status) | — | — | — |
| Datepicker | 1 | 6 (+1 var dinâmica) | 4 + DOM do vanilla-calendar-pro | popup no `body` | **sim** (popover, top layer) | **sim** |
| DialogBase / Dialog | 4 | 8 | — | `:root.dialog-open` (via scroll-lock) | top layer (verificado) | **sim** (scroll-lock) |
| Drawer | 4 | 7 | — | idem | top layer (verificado) | parcial |
| Menu | 9 | 8 (+5 vars) | 2 (botão "voltar") | `container: true` → `body` | opcional | — |
| NavOverflow | 15 | 11 (+1 var dinâmica) | 6 | `--bs-breakpoint-*` no `<html>` | — | **sim** |
| OtpInput | 10 | 1 | 3 | — | — | — |
| Popover | 3 | 4 (template) | template | (herda do Tooltip) | **sim** | (Tooltip) |
| Range | 7 | 3 | 6 (bolha, marcas) | — | — | — |
| ScrollSpy | 10 | 1 | 1 (sentinela) | alvo padrão `body` (observação) | — | — |
| Strength | 1 | 4 | — | — | — | — |
| Tab | 11 | — | — | — | — | — |
| Toast | 2 | — | — | — | — | — |
| Toggler | 1 | — | — | — | — | classe vem do usuário |
| Tooltip | 3 | 3 (template) + 4 dinâmicos | template | contêiner padrão `body` | **sim** | **sim** |
| util/component-functions | — | 2 (dinâmicos) | — | delegação no `document` | — | **sim** |
| util/scroll-lock | 2 | — | — | `<html>` | — | **sim** |
| util/swipe | 1 | — | — | — | — | — |
| util/index (`isDisabled`) | — | 1 | — | — | — | — |
| util/template-factory | — | — | `innerHTML` do template | — | — | **sim** |

## 3. Inventário por tipo

### 3.1 Classes e seletores estáticos — a transformação resolve

- **121 constantes** (apêndice A): `CLASS_NAME_*` são nomes de classe; `SELECTOR_*` são seletores,
  parseados com `postcss-selector-parser` (o mesmo do gerador): cada `.classe` vira referência ao
  módulo de nomes, `[data-bs-*]`, tags e pseudo-classes ficam.
- **Usos inline** (apêndice B): `classList.add/remove/toggle/contains`, `el.className = '…'`
  (inclusive com várias classes: `'nav-item nav-overflow-item'`, `'form-text fg-danger'`,
  `` `${CLASS_NAME_BUBBLE} tooltip bs-tooltip-top show` ``), `querySelector(All)`, `closest`,
  `matches`, `SelectorEngine.*`, delegação em `EventHandler.on(doc, evento, SELETOR, …)`.
- **Templates HTML** de Tooltip e Popover (`class="tooltip"`, `tooltip-arrow`, `tooltip-inner`,
  `popover`, `popover-arrow`, `popover-header`, `popover-body`).
- **`[class*=":drawer"]`** estático em `drawer.ts` (`SELECTOR_RESPONSIVE`, `SELECTOR_OPEN`): expandido
  como o gerador faz no CSS, para `:is(.sm\:drawer, .md\:drawer, …)` com as classes que casam.
- **Templates com `${CONSTANTE}`** (`` `.carousel-item:not(.${CLASS_NAME_CLONE})` ``,
  `` `${SELECTOR_SUBMENU} > ${SELECTOR_MENU}.${CLASS_NAME_SHOW}` ``): a parte literal é transformada;
  uma expressão em posição de classe (`.${X}`) precisa ser uma constante de classe já conhecida e vira
  seletor escapado; em outra posição, fica.
- Métodos que devolvem classe: `_getInstantClassName()`/`_getStaticClassName()` em DialogBase e Drawer
  (`'dialog-instant'`, `'drawer-static'`…).

**Homônimos (apêndice C, 49 literais):** texto igual ao de uma classe sem ser classe — `NAME` dos
componentes (`'dialog'`, `'menu'`, `'toast'`…, que também formam os nomes de evento), `DATA_KEY`
(`'bs.alert'`, que um detector ingênuo lê como o seletor `.alert`),
`setAttribute('role', 'menu')`, `eventName('show')`, `'visible'` comparado com estilo computado,
`closest('dialog')` (tag). Ficam como estão. É por isso que o transformador decide **pelo contexto
sintático**, não pelo texto: literal com texto de classe num contexto que ele não reconhece faz o
script parar, até alguém registrar a exceção com o motivo.

### 3.2 Nomes montados em tempo de execução — automático com uma regra a mais

| onde | expressão | valores possíveis |
|---|---|---|
| tooltip.ts:403 | `` `bs-${NAME}-auto` `` | `bs-tooltip-auto`, `bs-popover-auto` |
| tooltip.ts:460 | `` `${NAME}-instant` `` | `tooltip-instant`, `popover-instant` |
| tooltip.ts:515, 538 | `` `.${NAME}-arrow` `` | `.tooltip-arrow`, `.popover-arrow` |
| util/component-functions.ts:35 | `` `.${name}, [class*=":${name}"]` `` | `.alert`, `.dialog`, `.drawer`, `.toast`… + variantes `lg:drawer` |
| nav-overflow.ts:275 | `` `--bs-breakpoint-${value}` `` | `--bs-breakpoint-sm` … `-2xl` |
| datepicker.ts:881 | `` `--${prefix}theme-${role}` `` (`prefix` ∈ `''`, `'bs-'`) | `--bs-theme-bg` … e `--theme-*` (não existe no CSS) |

Regra proposta: o padrão (`bs-*-auto`) é casado, no transformador, contra **todos** os nomes de
origem conhecidos; sai uma tabela pequena `{ 'bs-tooltip-auto': N.bsTooltipAuto, … }` e a expressão
vira uma consulta nela. Valor fora da tabela em tempo de execução lança erro com o nome. O
`[class*=":${name}"]` de `component-functions` fica como ajuste manual (é atributo + expressão).

### 3.3 Custom properties

| referência | uso | existe no CSS? |
|---|---|---|
| `--bs-carousel-interval` | `setProperty` | sim |
| `--bs-carousel-items`, `--bs-carousel-items-peek` | `getPropertyValue` | sim |
| `--bs-range-fill` | `setProperty` | sim |
| `--bs-menu-available-width/-height` | `setProperty`/`removeProperty` | sim |
| `--bs-menu-stack-submenus` | `getPropertyValue` | sim |
| `--bs-breakpoint-*` (dinâmico) | `getPropertyValue` no `<html>` | sim, mas na raiz do tema (ver 3.5) |
| `--bs-theme-*` (dinâmico, Datepicker) | copia do gatilho para o popup | sim |
| `--theme-*` (Datepicker, prefixo vazio) | idem | não (e não é `--bs-`: o gerador não renomeia) |
| `--drawer-inline` | `getPropertyValue` | sim, mas não é `--bs-`: o gerador não renomeia, o JS também não |

Todas as `--bs-*` usadas existem no `names.json`. O problema é que **`names.js` não exporta custom
properties** (só classes, temas, `vars` e `body`) — ver 5.3.

### 3.4 Keyframes

O JS não referencia nenhum nome de `@keyframes` (nem `animationName`, `animationend` ou
`getAnimations`). As animações vêm só do CSS, que o gerador já renomeia. Nada a fazer no runtime.

### 3.5 `document.documentElement` e `document.body`

| onde | o que faz | decisão proposta |
|---|---|---|
| util/scroll-lock.ts | põe `dialog-open` no `<html>`; o CSS `:root.dialog-open { overflow: hidden }` trava a rolagem; mede a barra de rolagem no `<html>` e compensa com `padding` (e `margin` em `.fixed-top/.fixed-bottom/.is-fixed`) | **revisto (seção 7):** o runtime não trava nada por conta própria; a trava vai para o elemento que o usuário indicar na opção `scrollLock`. Ajuste manual |
| nav-overflow.ts:274 | lê `--bs-breakpoint-<x>` em `getComputedStyle(<html>)` | **raiz do tema:** lê do próprio elemento (custom properties herdam, então vem da raiz mais próxima). Ajuste manual + nome dinâmico (3.2) |
| tooltip.ts:940 | `container: false` → `document.body` | **raiz do tema** do elemento de origem (3.6). Ajuste manual |
| tooltip.ts:286 | dentro de `<dialog>` aberto, troca `body` pelo dialog | mantém, comparando com "contêiner padrão" em vez de `document.body`. Ajuste manual |
| datepicker.ts:661 | popup em `dialog \|\| document.body` | `dialog`, senão **raiz do tema**, senão `body`. Ajuste manual |
| menu.ts:617 | `container: true` → `document.body` | mantém: é escolha explícita do usuário. Documentar que sai do tema |
| scrollspy.ts:178 | `target` padrão = `document.body` | mantém: é o alvo observado, não estilo |
| scrollspy.ts:269, 317 | altura da viewport, `scrollingElement` | mantém (geometria da página) |
| tooltip.ts:308/346, menu.ts:257 | hack de toque: listeners vazios nos filhos do `body` (iOS) | mantém |
| util/index.ts:205 `isRTL()` | lê `dir` do `<html>` | mantém (comportamento do Bootstrap; não é nome) |
| datepicker.ts:918 | `MutationObserver` no `<html>` para `data-bs-theme`/`class`/`style`/`dir` | mantém (observa a página toda) |
| dom/selector-engine.ts | raiz padrão das buscas = `<html>` | mantém: os nomes de classe são iguais em todos os temas |
| delegação (`EventHandler.on(document, …)`) | data API | mantém |

### 3.6 Elementos fora da árvore e top layer

| caso | hoje | proposta |
|---|---|---|
| Tooltip / Popover | `body`; dentro de `<dialog>` aberto, o dialog | **raiz do tema** do gatilho (ancestral mais próximo com a classe `vars`); dentro de `<dialog>` aberto, o dialog (que já está dentro do tema); sem raiz e sem `container`, erro (seção 7). `container` explícito continua valendo |
| Datepicker (popup) | `popover="manual"` em `dialog \|\| body` | `dialog`, senão raiz do tema; sem raiz, erro (seção 7). Por ser top layer, não sofre recorte por `overflow` do contêiner |
| Menu | fica no lugar (`container: false`) | sem mudança |
| `<dialog>` (Dialog, Drawer) | fica no lugar; `showModal()` só muda a renderização | sem mudança |

**Verificado no Chromium** (darkly escuro, `showModal()`, lido após a transição): o `<dialog>` em top
layer e o seu `::backdrop` recebem o estilo do tema nas duas variantes — fundo `rgb(48,48,48)`,
`border-radius: 12px`, largura 500px; `::backdrop` `rgba(0,0,0,0.65)` com `blur(8px)` —, idênticos ao
Bootswatch original. O `@scope` vale pela posição no DOM, não pela camada de renderização, e o
`::backdrop` herda do elemento de origem.

Efeito colateral a documentar: um tooltip dentro da raiz do tema fica sujeito ao `overflow: hidden` e
ao contexto de empilhamento dos ancestrais, o que no `body` não acontecia. É a troca que o Bootstrap já
oferece pela opção `container`; o usuário pode passar `container` para fugir disso (perdendo o tema, se
for fora da raiz).

### 3.7 Elementos que o runtime cria (carimbo, modo `stamped`)

- **31 `document.createElement`** em 10 arquivos, todos dentro de métodos de instância (há
  `this._element` para achar a raiz), exceto `TemplateFactory.toHtml`, que não tem elemento.
- **Template por `innerHTML`** (TemplateFactory): os elementos do template recebem o carimbo **antes**
  do conteúdo entrar; conteúdo do usuário (`title`/`content` com `html: true`) não é carimbado.
- **`el.className = '…'`** apaga um carimbo já posto — inclusive em clone de marcação do usuário
  (`nav-overflow.ts:439`, `clonedLink.className = 'menu-item'`). Vira uma atribuição que preserva a
  classe do tema.
- **`cloneNode`** (Carousel, NavOverflow) copia as classes do original, carimbo incluído.
- **DOM do vanilla-calendar-pro** dentro do popup do Datepicker: 77 seletores `[data-vc=…]`; no modo
  carimbado cada elemento precisa do carimbo, e quem cria é a biblioteca. Proposta: carimbar a
  subárvore do popup a cada renderização (`MutationObserver` no popup). Ajuste manual.
- No modo `native` o runtime **não carimba**: a classe do tema num elemento interno faria dele uma nova
  raiz de `@scope`.

### 3.8 Classes que vêm do usuário (responsabilidade dele)

Toggler (`data-bs-value`, classe que o usuário escolhe), `customClass` do Tooltip/Popover, seletores
em `data-bs-target`/`href="#…"`/`href=".x"`, conteúdo HTML de tooltip/popover. No modo com hash, o
usuário escreve o nome final (vindo do `names.js`).

### 3.9 Classes usadas pelo JS que não existem em nenhum CSS

`carousel-item-clone`, `is-fixed`, `nav-overflow-keep`, `nav-overflow-menu`, `nav-overflow-text`,
`nav-overflow-toggle`, `pointer-event` (conferido em `bootstrap.css` e no SCSS). O gerador não as
conhece, então não há nome final para elas no `names.js`. Algumas o usuário escreve na marcação
(`nav-overflow-keep`, `is-fixed`). Ver 5.3.

## 4. O que a transformação automática não resolve sozinha

Cada item vira um ajuste ancorado no transformador: ele procura o trecho original exato e, se não
achar (ou achar mais de um), para com mensagem dizendo que o Bootstrap mudou ali.

1. **scroll-lock** — trava só no elemento da opção `scrollLock`; padrão desligado (seção 7).
2. **NavOverflow** — `--bs-breakpoint-*` lido do elemento, não do `<html>`.
3. **Tooltip** — contêiner padrão = raiz do tema; a troca pelo `<dialog>` aberto compara com o padrão.
4. **Datepicker** — popup na raiz do tema; carimbo do DOM do vanilla-calendar-pro; a cópia de
   `--bs-theme-*` usa os nomes do módulo (a parte `--theme-*` fica).
5. **component-functions** — `.${name}, [class*=":${name}"]` vira consulta a uma tabela por
   componente (classe base + variantes responsivas).
6. **TemplateFactory** — opção nova para carimbar os elementos do template antes do conteúdo.
7. **Classes sem CSS** (3.9) — dependem de decisão sobre o gerador (5.3).

## 5. Proposta de desenho

### 5.1 Pacote

Pasta nova **`next-js/`**, irmã de `next/`, pacote privado próprio (`@arijs/bootswatch-next-js`):

```
next-js/
  package.json          bootstrap 6.0.0-alpha.2, typescript, esbuild (dev); @floating-ui/dom e
                        vanilla-calendar-pro (peer)
  README.md
  bin/transform.mjs     lê node_modules/bootstrap/js/src e grava gen/ + dist/
  transform/            regras por contexto, seletores, HTML, ajustes ancorados (4), exceções (homônimos)
  runtime/              código nosso, escrito à mão e pequeno: raiz do tema, carimbo, contêiner, tabelas
  gen/                  TS gerado (versionado, para revisar o diff quando o Bootstrap mudar)
  dist/                 JS por módulo (esbuild, sem bundle) + .d.ts
  test/                 Playwright: comparação com o Bootstrap original, temas aninhados, literais
```

Cada componente continua um módulo; os imports entre eles são os do próprio Bootstrap (Popover →
Tooltip, Combobox e NavOverflow → Menu, Dialog/Drawer → DialogBase). Importar `dist/collapse.js` não
puxa nenhum outro componente.

### 5.2 Como os nomes chegam

O código gerado importa os nomes de **um especificador só**, `#bootswatch-names`
(`import * as N from '#bootswatch-names'`, com acesso estático `N.show`, `N.collapse`). Quem decide
qual arquivo é esse especificador é quem consome:

- **com bundler** (Vite, esbuild, Rollup): alias `#bootswatch-names` → `next/dist/<variante>/names.js`
  (ou o `names.js` de uma configuração própria). Import estático: o bundler descarta os nomes que o
  componente não usa;
- **sem bundler**: `<script type="importmap">` com a mesma entrada. Os `dist/*.js` do runtime são os
  mesmos para qualquer variante: **trocar de variante não exige rebuild do runtime**, só apontar o
  mapa para outro `names.js`;
- **objeto em tempo de execução**: o transformador gera também `names-global.js`, que lê
  `globalThis.BOOTSWATCH_NAMES` (o `names.json`) no carregamento e exporta os mesmos identificadores.
  Serve para nomes que vêm de uma API, por exemplo. O objeto precisa existir antes de o runtime
  carregar (um `<script>` comum antes dos módulos), porque o Bootstrap monta seletores e registra a
  delegação no carregamento do módulo. Fazer o runtime aceitar nomes **depois** do import exigiria
  tornar preguiçosa cada constante de módulo e cada delegação — mais superfície de transformação para
  um caso que o mapa de import já cobre. Não recomendo.

São dois jeitos de entregar os nomes ao **mesmo** código compilado, sem duplicação. O runtime não tem
lista de classes: os nomes de origem usados aparecem só como chaves de consulta no `names-global.js` e
em `gen/names-used.json` (gerado a partir do fonte do Bootstrap, para conferência).

Seletores são montados uma vez, no carregamento: `` `.${esc(N.collapse)}.${esc(N.show)}` `` com
`CSS.escape` (o nome final de `lg:drawer`, sem hash, é `lg:drawer`, que precisa de escape).

Proposta: **sem padrão embutido** para `#bootswatch-names`. Esquecer de configurar dá erro de
resolução no build ou no navegador, em vez de o runtime rodar com os nomes de outra variante e não
casar nada sem aviso.

### 5.3 O que o runtime precisa do gerador (mudanças em `next/src` — preciso do seu ok)

1. **`names.js` exportar as custom properties.** Hoje só o `names.json` as tem. Proposta: um export
   por variável com prefixo `$`, que nenhum identificador de classe usa:
   `export const $carouselInterval = "--bzsscyz"` (para `--bs-carousel-interval`).
2. **`names.js` exportar o modo e a lista de classes de tema**: `export const scope = "stamped"` e
   `export const themeClasses = ["b17f17r", …]`. O runtime precisa saber se carimba e qual classe da
   raiz é a do tema (a raiz pode ter classes do usuário).
3. **Classes que só o JS usa** (3.9): opção `extraClasses` no gerador (ou `gen.addClasses()`), para
   elas entrarem no namer e no `names.js` com o mesmo prefixo/hash. O `bin/build.mjs` passaria a lista
   que o transformador grava em `next-js/gen/js-only-classes.json`. Alternativa sem mexer no gerador:
   o runtime aplica só o `prefix`… mas ele não conhece o hash do usuário, então não serve com hash
   próprio.
4. (Não é do runtime, mas achei) **Identificadores que colidem** em `names.js` recebem `_` pela ordem:
   `lg:me-1` → `lgMe1_` e `lg:me--1` → `lgMe1`. São 24 pares, todos de margem negativa. Nenhum é usado
   pelo JS; fica a sugestão de um nome determinístico (`--1` → `N1`, por exemplo) ou de erro na
   colisão.

Sem 1 e 2 o runtime não funciona; sem 3 sobram 7 nomes literais do Bootstrap (o teste de literais
falharia).

### 5.4 Raiz do tema

Módulo `runtime/theme.ts`, escrito à mão:

- `themeRoot(el)` — ancestral mais próximo com a classe `N.vars`, atravessando shadow roots pelo
  `host`; `null` se não houver.
- `themeClass(root)` — a classe da raiz que está em `N.themeClasses`.
- `stamp(el, ref)` — no modo `stamped`, põe em `el` a classe do tema da raiz de `ref` (o elemento do
  componente); no `native`, não faz nada.
- `createElement(tag, ref)`, `setClassName(el, value)` — o que o transformador põe no lugar de
  `document.createElement` e de `el.className = …`.
- `defaultContainer(el)` — `themeRoot(el)`; sem raiz, erro pedindo `container` (seção 7).

Nos temas aninhados, a raiz mais próxima é a de dentro, então tooltip, popover e menu de um
componente interno usam o tema interno.

### 5.5 Transformador

1. Lê cada `.ts` com a API do compilador TypeScript e percorre os literais de string e template.
2. Classifica pelo contexto: constante `CLASS_NAME_*`/`SELECTOR_*`/`PROPERTY_*`, argumento de
   `classList.*`, atribuição a `className`, retorno de `_get*ClassName`, argumento de
   `querySelector`/`closest`/`matches`/`SelectorEngine.*`/delegação, `getPropertyValue`/`setProperty`,
   template HTML.
3. Reescreve com edições por posição (o resto do arquivo fica byte a byte igual), aplica os ajustes
   ancorados (seção 4) e grava `gen/*.ts`.
4. **Falha com mensagem** (arquivo:linha, trecho e o que fazer) quando: um literal tem texto de classe,
   seletor com classe, `class="` ou `--bs-` num contexto não reconhecido e não está nas exceções; um
   nome não existe no `names.json` nem na lista de classes só do JS; uma expressão em posição de classe
   não é uma constante conhecida nem um padrão expansível; um ajuste ancorado não acha o trecho; o
   padrão de um nome dinâmico não casa com nenhum nome.
5. Compila `gen/` para `dist/` com esbuild (um arquivo por módulo, imports preservados) e gera os
   `.d.ts` com `tsc`.

### 5.6 Testes (etapa 4)

Playwright/Chromium, CSS de `next/dist/scope`, `next/dist/hashed` e uma configuração `native` +
prefixo `x-` + hash próprio:

- por componente interativo (Alert, Button, Carousel, Collapse, Combobox, Datepicker, Dialog, Drawer,
  Menu, NavOverflow, OtpInput, Popover, Range, ScrollSpy, Strength, Tab, Toast, Toggler, Tooltip):
  abrir/fechar/alternar na mesma marcação com o Bootstrap original e com o nosso, comparando classes
  de estado (traduzidas pelo `names.json`), visibilidade e estilo computado;
- dois temas lado a lado e um aninhado em outro: componente interno usa o tema interno, inclusive
  tooltip, popover, menu e popup do Datepicker;
- `<dialog>`/`::backdrop` nos dois modos (já conferido à mão acima);
- teste de literais: falha se o `dist/` tiver como literal qualquer classe do `names.json` em contexto
  de classe, seletor ou HTML, ou qualquer `--bs-*`.

## 6. Decisões pedidas

1. Desenho geral (pacote `next-js/`, especificador `#bootswatch-names`, mapa de import/alias como
   caminho principal, `names-global.js` como alternativa, sem padrão embutido).
2. Mudanças 1, 2 e 3 do gerador (5.3); a 4 é opcional.
3. ~~Trava de rolagem global no `<html>`~~ — substituída pela seção 7.
4. Contêiner padrão do Tooltip/Popover na raiz do tema, aceitando o recorte por `overflow` (3.6).

## 7. Revisão: nada global implícito

Pedido depois da etapa 1: evitar qualquer alteração implícita no `<html>`/`body` e deixar ao usuário
a escolha do elemento que recebe a trava (`overflow: hidden` etc.).

### 7.1 O que de fato rola por trás de um `<dialog>` modal (medido no Chromium)

| situação | sem trava | com `overflow: hidden` no alvo |
|---|---|---|
| a página rola (viewport) | **rola** (800px com a roda sobre o backdrop) | não rola |
| um contêiner interno rola (`div` com `overflow: auto`) | não rola | não rola |

Com `showModal()` o resto da página fica inerte; a roda sobre o backdrop sobe direto para a viewport.
Então a única rolagem que escapa é a da **página**, e um contêiner interno não precisa de trava. Isso
também mostra que a regra que o gerador produziu de `:root.dialog-open`
(`.tema.vars.dialog-open { overflow: hidden }`) não trava nada útil na raiz de um tema que não seja o
rolador — e numa raiz comum ainda criaria recorte e contexto de formatação novo enquanto o diálogo
estiver aberto.

### 7.2 Proposta: opção `scrollLock` (Dialog e Drawer)

- **Padrão `false`:** o runtime não toca em `<html>`, `body` nem em nenhum outro elemento fora do
  componente.
- Valores: `false` | elemento | seletor | função `(dialog) => elemento | null`. Como toda opção do
  Bootstrap, vale também por atributo (`data-bs-scroll-lock="html"`) e como padrão de todos pelo
  mecanismo do próprio Bootstrap (`Dialog.Default.scrollLock = document.documentElement`), sempre
  escrito pelo usuário.
- No alvo, enquanto houver diálogo modal aberto que o use: classe `dialog-open` (nome do módulo),
  `overflow: hidden` inline, compensação da barra de rolagem medida **nele** (`padding`) e margem nos
  `.fixed-top`/`.fixed-bottom`/`.is-fixed` **dentro dele** que de fato alargarem. Tudo volta ao valor
  anterior no fechamento; a contagem é por alvo (dois diálogos no mesmo alvo, uma trava).
- Só age quando o diálogo abre como modal com trava (Dialog `modal: true`; Drawer sem `scroll`), como
  hoje.
- O observador que percebe um diálogo removido sem `close()` passa a observar o documento só para
  leitura; não escreve nada.
- Na documentação: pela 7.1, o alvo útil é `document.documentElement` quando a página rola.
- Alternativa sem JS, inteira do usuário: `:root:has(dialog:modal) { overflow: hidden }` (testado: trava
  com o modal aberto, solta fechado), com `scrollbar-gutter: stable` no `<html>` para não deslocar o
  layout (não testado: o Chromium headless usa barra sobreposta, de largura zero; pelo mesmo motivo a
  compensação de largura da `scrollLock` só pode ser testada com barra de largura real).

### 7.3 Demais pontos que dependiam do `<html>`/`body`

| ponto | proposta anterior | agora |
|---|---|---|
| Tooltip/Popover sem raiz de tema e sem `container` | cair no `body` | **erro** dizendo que o gatilho está fora de qualquer tema e pedindo `container` |
| popup do Datepicker sem raiz de tema | cair no `body` | **erro**, idem |
| hack de toque (iOS) do Tooltip e do Menu: listeners vazios em **todos os filhos do `body`** | manter | listener vazio só na **raiz do tema** do gatilho. Toque fora do tema deixa de fechar o tooltip no iOS. Sem iOS aqui, fica sem teste |
| `--bs-breakpoint-*` (NavOverflow) | ler do elemento | mantido |
| Menu `container: true` → `body` | manter | mantido: é escolha explícita do usuário |

Só leitura, sem escrita no `<html>`: `isRTL()` (`dir` do `<html>`), buscas do `SelectorEngine` a partir
do documento, viewport do ScrollSpy, observador de tema do Datepicker. Ficam como estão.

**Delegação no `document`:** cada componente registra, ao ser importado, listeners de clique/teclado
no `document` (a data API). Não altera o `<html>`, mas é efeito global implícito do import. Opções:
manter automática (como o Bootstrap) ou o transformador envolver os registros de nível de módulo numa
função exportada `enableDataApi(raiz = document)`, que o usuário chama. Pendente de decisão.

## Apêndice A — constantes de classe, seletor e custom property

| arquivo:linha | constante | valor |
|---|---|---|
| alert.ts:23 | `CLASS_NAME_HIDING` | `'hiding'` |
| alert.ts:24 | `CLASS_NAME_SHOW` | `'show'` |
| button.ts:23 | `CLASS_NAME_ACTIVE` | `'active'` |
| button.ts:24 | `SELECTOR_DATA_TOGGLE` | `'[data-bs-toggle="button"]'` |
| carousel.ts:38 | `CLASS_NAME_CAROUSEL` | `'carousel'` |
| carousel.ts:39 | `CLASS_NAME_ACTIVE` | `'active'` |
| carousel.ts:40 | `CLASS_NAME_FADE` | `'carousel-fade'` |
| carousel.ts:41 | `CLASS_NAME_CENTER` | `'carousel-center'` |
| carousel.ts:42 | `CLASS_NAME_AUTO` | `'carousel-auto'` |
| carousel.ts:43 | `CLASS_NAME_CLONE` | `'carousel-item-clone'` |
| carousel.ts:44 | `CLASS_NAME_PAUSED` | `'paused'` |
| carousel.ts:47 | `CLASS_NAME_PLAYING` | `'carousel-playing'` |
| carousel.ts:52 | `PROPERTY_INTERVAL` | `'--bs-carousel-interval'` |
| carousel.ts:70 | `SELECTOR_ACTIVE` | `'.active'` |
| carousel.ts:73 | `SELECTOR_ITEM` | ``.carousel-item:not(.${CLASS_NAME_CLONE})`` |
| carousel.ts:75 | `SELECTOR_INNER` | `'.carousel-inner'` |
| carousel.ts:76 | `SELECTOR_INDICATORS` | `'.carousel-indicators'` |
| carousel.ts:77 | `SELECTOR_PLAY_PAUSE` | `'.carousel-control-play-pause'` |
| carousel.ts:78 | `SELECTOR_DATA_SLIDE` | `'[data-bs-slide], [data-bs-slide-to]'` |
| carousel.ts:79 | `SELECTOR_DATA_SLIDE_PREV` | `'[data-bs-slide="prev"]'` |
| carousel.ts:80 | `SELECTOR_DATA_SLIDE_NEXT` | `'[data-bs-slide="next"]'` |
| carousel.ts:81 | `SELECTOR_DATA_AUTOPLAY` | `'[data-bs-autoplay="true"]'` |
| collapse.ts:34 | `CLASS_NAME_SHOW` | `'show'` |
| collapse.ts:35 | `CLASS_NAME_COLLAPSE` | `'collapse'` |
| collapse.ts:36 | `CLASS_NAME_DEEPER_CHILDREN` | ``:scope .${CLASS_NAME_COLLAPSE} .${CLASS_NAME_COLLAPSE}`` |
| collapse.ts:38 | `SELECTOR_ACTIVES` | `'.collapse.show'` |
| collapse.ts:39 | `SELECTOR_DATA_TOGGLE` | `'[data-bs-toggle="collapse"]'` |
| combobox.ts:41 | `CLASS_NAME_SHOW` | `'show'` |
| combobox.ts:42 | `CLASS_NAME_SELECTED` | `'selected'` |
| combobox.ts:43 | `CLASS_NAME_PLACEHOLDER` | `'combobox-placeholder'` |
| combobox.ts:47 | `SELECTOR_DATA_TOGGLE` | `'[data-bs-toggle="combobox"]'` |
| combobox.ts:48 | `SELECTOR_MENU` | `'.menu'` |
| combobox.ts:49 | `SELECTOR_MENU_ITEM` | `'.menu-item[data-bs-value]'` |
| combobox.ts:50 | `SELECTOR_VISIBLE_ITEMS` | `'.menu-item[data-bs-value]:not(.disabled):not(:disabled)'` |
| combobox.ts:51 | `SELECTOR_VALUE` | `'.combobox-value'` |
| combobox.ts:52 | `SELECTOR_SEARCH_INPUT` | `'.combobox-search-input'` |
| combobox.ts:53 | `SELECTOR_NO_RESULTS` | `'.combobox-no-results'` |
| datepicker.ts:51 | `SELECTOR_DATA_TOGGLE` | `'[data-bs-toggle="datepicker"]'` |
| dialog.ts:27 | `CLASS_NAME_NONMODAL` | `'dialog-nonmodal'` |
| dialog.ts:28 | `CLASS_NAME_INSTANT` | `'dialog-instant'` |
| dialog.ts:29 | `CLASS_NAME_SWAP_IN` | `'dialog-swap-in'` |
| dialog.ts:31 | `SELECTOR_DATA_TOGGLE` | `'[data-bs-toggle="dialog"]'` |
| drawer.ts:29 | `SELECTOR_DATA_TOGGLE` | `'[data-bs-toggle="drawer"]'` |
| drawer.ts:30 | `SELECTOR_RESPONSIVE` | `'dialog[class*="\\:drawer"]'` |
| drawer.ts:31 | `SELECTOR_OPEN` | `'dialog.drawer[open], dialog[open][class*="\\:drawer"]'` |
| drawer.ts:32 | `SELECTOR_RESIZE` | ``${SELECTOR_OPEN}, ${SELECTOR_RESPONSIVE}`` |
| menu.ts:83 | `CLASS_NAME_SHOW` | `'show'` |
| menu.ts:84 | `CLASS_NAME_MENU_BACK` | `'menu-back'` |
| menu.ts:86 | `SELECTOR_DATA_TOGGLE` | `'[data-bs-toggle="menu"]:not(.disabled):not(:disabled)'` |
| menu.ts:88 | `SELECTOR_MENU` | `'.menu'` |
| menu.ts:89 | `SELECTOR_SUBMENU` | `'.submenu'` |
| menu.ts:90 | `SELECTOR_SUBMENU_TOGGLE` | `'.submenu > .menu-item'` |
| menu.ts:91 | `SELECTOR_NAVBAR_NAV` | `'.navbar-nav'` |
| menu.ts:92 | `SELECTOR_VISIBLE_ITEMS` | `'.menu-item:not(.disabled):not(:disabled)'` |
| menu.ts:93 | `SELECTOR_TAB_STOPS` | `':is(a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]):not(:disabled, .disabled)'` |
| nav-overflow.ts:27 | `CLASS_NAME_OVERFLOW` | `'nav-overflow'` |
| nav-overflow.ts:28 | `CLASS_NAME_OVERFLOW_MENU` | `'nav-overflow-menu'` |
| nav-overflow.ts:29 | `CLASS_NAME_HIDDEN` | `'d-none'` |
| nav-overflow.ts:30 | `CLASS_NAME_KEEP` | `'nav-overflow-keep'` |
| nav-overflow.ts:31 | `CLASS_NAME_INITIALIZED` | `'nav-overflow-initialized'` |
| nav-overflow.ts:32 | `CLASS_NAME_SUBMENU` | `'submenu'` |
| nav-overflow.ts:33 | `CLASS_NAME_SHOW` | `'show'` |
| nav-overflow.ts:35 | `SELECTOR_NAV` | `'.nav'` |
| nav-overflow.ts:36 | `SELECTOR_NAV_ITEM` | `'.nav-item'` |
| nav-overflow.ts:37 | `SELECTOR_NAV_LINK` | `'.nav-link'` |
| nav-overflow.ts:38 | `SELECTOR_OVERFLOW_TOGGLE` | `'.nav-overflow-toggle'` |
| nav-overflow.ts:39 | `SELECTOR_OVERFLOW_MENU` | `'.nav-overflow-menu'` |
| nav-overflow.ts:40 | `SELECTOR_CUSTOM_ICON` | `'[data-bs-overflow-icon]'` |
| nav-overflow.ts:41 | `SELECTOR_MENU` | `'.menu'` |
| nav-overflow.ts:42 | `SELECTOR_MENU_TOGGLE` | `'[data-bs-toggle="menu"]'` |
| otp-input.ts:26 | `SELECTOR_DATA_OTP` | `'[data-bs-otp]'` |
| otp-input.ts:27 | `SELECTOR_INPUT` | `'input'` |
| otp-input.ts:29 | `CLASS_NAME_INPUT` | `'otp-input'` |
| otp-input.ts:30 | `CLASS_NAME_RENDERED` | `'otp-rendered'` |
| otp-input.ts:31 | `CLASS_NAME_SLOTS` | `'otp-slots'` |
| otp-input.ts:32 | `CLASS_NAME_SLOT` | `'otp-slot'` |
| otp-input.ts:33 | `CLASS_NAME_SLOT_FILLED` | `'otp-slot-filled'` |
| otp-input.ts:34 | `CLASS_NAME_SLOT_ACTIVE` | `'otp-slot-active'` |
| otp-input.ts:35 | `CLASS_NAME_SLOT_SELECTED` | `'otp-slot-selected'` |
| otp-input.ts:36 | `CLASS_NAME_SEPARATOR` | `'otp-separator'` |
| popover.ts:18 | `SELECTOR_TITLE` | `'.popover-header'` |
| popover.ts:19 | `SELECTOR_CONTENT` | `'.popover-body'` |
| popover.ts:20 | `SELECTOR_DATA_TOGGLE` | `'[data-bs-toggle="popover"]'` |
| range.ts:34 | `SELECTOR_RANGE` | `'.form-range'` |
| range.ts:35 | `SELECTOR_INPUT` | `'.form-range-input'` |
| range.ts:37 | `CLASS_NAME_BUBBLE` | `'form-range-bubble'` |
| range.ts:38 | `CLASS_NAME_TICKS` | `'form-range-ticks'` |
| range.ts:39 | `CLASS_NAME_TICK` | `'form-range-tick'` |
| range.ts:40 | `CLASS_NAME_TICK_LABEL` | `'form-range-tick-label'` |
| range.ts:44 | `PROPERTY_FILL` | `'--bs-range-fill'` |
| scrollspy.ts:32 | `CLASS_NAME_MENU_ITEM` | `'menu-item'` |
| scrollspy.ts:33 | `CLASS_NAME_ACTIVE` | `'active'` |
| scrollspy.ts:35 | `SELECTOR_DATA_SPY` | `'[data-bs-spy="scroll"]'` |
| scrollspy.ts:36 | `SELECTOR_TARGET_LINKS` | `'[href]'` |
| scrollspy.ts:37 | `SELECTOR_NAV_LIST_GROUP` | `'.nav, .list-group'` |
| scrollspy.ts:38 | `SELECTOR_NAV_LINKS` | `'.nav-link'` |
| scrollspy.ts:39 | `SELECTOR_NAV_ITEMS` | `'.nav-item'` |
| scrollspy.ts:40 | `SELECTOR_LIST_ITEMS` | `'.list-group-item'` |
| scrollspy.ts:41 | `SELECTOR_LINK_ITEMS` | ``${SELECTOR_NAV_LINKS}, ${SELECTOR_NAV_ITEMS} > ${SELECTOR_NAV_LINKS}, ${SELECTOR_LIST_ITEMS}`` |
| scrollspy.ts:42 | `SELECTOR_MENU_TOGGLE` | `'[data-bs-toggle="menu"]'` |
| strength.ts:24 | `SELECTOR_DATA_STRENGTH` | `'[data-bs-strength]'` |
| tab.ts:39 | `CLASS_NAME_ACTIVE` | `'active'` |
| tab.ts:40 | `CLASS_NAME_SHOW` | `'show'` |
| tab.ts:41 | `SELECTOR_MENU_TOGGLE` | `'[data-bs-toggle="menu"]'` |
| tab.ts:42 | `SELECTOR_MENU` | `'.menu'` |
| tab.ts:43 | `NOT_SELECTOR_MENU_TOGGLE` | ``:not(${SELECTOR_MENU_TOGGLE})`` |
| tab.ts:45 | `SELECTOR_TAB_PANEL` | `'.list-group, .nav, [role="tablist"]'` |
| tab.ts:46 | `SELECTOR_OUTER` | `'.nav-item, .list-group-item'` |
| tab.ts:47 | `SELECTOR_INNER` | ``.nav-link${NOT_SELECTOR_MENU_TOGGLE}, .list-group-item${NOT_SELECTOR_MENU_TOGGLE}, [role="tab"]${NOT_SELECTOR_MENU_TOGGLE}`` |
| tab.ts:48 | `SELECTOR_DATA_TOGGLE` | `'[data-bs-toggle="tab"]'` |
| tab.ts:49 | `SELECTOR_INNER_ELEM` | ``${SELECTOR_INNER}, ${SELECTOR_DATA_TOGGLE}`` |
| tab.ts:51 | `SELECTOR_DATA_TOGGLE_ACTIVE` | ``.${CLASS_NAME_ACTIVE}[data-bs-toggle="tab"]`` |
| toast.ts:29 | `CLASS_NAME_INSTANT` | `'toast-instant'` |
| toast.ts:30 | `CLASS_NAME_SHOW` | `'show'` |
| toggler.ts:24 | `SELECTOR_DATA_TOGGLE` | `'[data-bs-toggle="toggler"]'` |
| tooltip.ts:49 | `CLASS_NAME_SHOW` | `'show'` |
| tooltip.ts:51 | `SELECTOR_TOOLTIP_INNER` | `'.tooltip-inner'` |
| tooltip.ts:52 | `SELECTOR_DATA_TOGGLE` | `'[data-bs-toggle="tooltip"]'` |
| util/scroll-lock.ts:10 | `CLASS_NAME_OPEN` | `'dialog-open'` |
| util/scroll-lock.ts:11 | `SELECTOR_FIXED_CONTENT` | `'.fixed-top, .fixed-bottom, .is-fixed'` |
| util/swipe.ts:27 | `CLASS_NAME_POINTER_EVENT` | `'pointer-event'` |

121 constantes.

## Apêndice B — literais com nome de classe, seletor, HTML ou custom property (fora das constantes)

Detecção automática por conteúdo + contexto do AST. `dinâmico` = template com `${…}` dentro do nome.

| arquivo:linha | tipo | contexto | literal |
|---|---|---|---|
| carousel.ts:776 | var | `call num#0` | `'--bs-carousel-items'` |
| carousel.ts:777 | var | `call num#0` | `'--bs-carousel-items-peek'` |
| combobox.ts:151 | seletor | `call …findOne#0` | `'.combobox-input, .form-ghost'` |
| combobox.ts:162 | classe | `assign ….className` | `'menu'` |
| combobox.ts:298 | classe | `call …classList.remove#0` | `'active'` |
| combobox.ts:337 | classe | `assign ….className` | `'menu-item'` |
| combobox.ts:425 | seletor | `call …closest#0` | `'.chip'` |
| combobox.ts:452 | classe | `call …classList.toggle#0` | `'active'` |
| combobox.ts:599 | classe | `assign ….className` | `'visually-hidden'` |
| combobox.ts:605 | seletor | `call …findOne#0` | `'.menu-item-content > span:first-child'` |
| combobox.ts:649 | classe | `assign ….className` | `'chip'` |
| combobox.ts:654 | classe | `assign ….className` | `'chip-dismiss'` |
| combobox.ts:684 | classe | `call …classList.toggle#0` | `'disabled'` |
| combobox.ts:697 | classe | `call …classList.remove#0` | `'active'` |
| combobox.ts:704 | classe | `call …classList.add#0` | `'active'` |
| combobox.ts:749 | seletor | `call …closest#0` | `'.chip, .menu'` |
| combobox.ts:754 | seletor | `call …on#2` | `'.chip'` |
| combobox.ts:756 | seletor | `call …closest#0` | `'.chip-dismiss'` |
| combobox.ts:760 | seletor | `call …on#2` | `'.chip'` |
| combobox.ts:765 | seletor | `call …closest#0` | `'.chip'` |
| combobox.ts:774 | seletor | `call …on#2` | `'.chip'` |
| combobox.ts:775 | seletor | `call …closest#0` | `'.chip-dismiss'` |
| combobox.ts:781 | seletor | `call …closest#0` | `'.chip'` |
| combobox.ts:784 | seletor | `call …on#2` | `'.chip'` |
| combobox.ts:785 | seletor | `call …on#2` | `'.chip-dismiss'` |
| combobox.ts:788 | seletor | `call …closest#0` | `'.chip'` |
| combobox.ts:926 | seletor | `call …closest#0` | `'.chip'` |
| combobox.ts:1290 | seletor | `call …findOne#0` | `'.menu-item-content > span:first-child'` |
| combobox.ts:1405 | classe | `call …classList.toggle#0` | `'d-none'` |
| combobox.ts:1514 | seletor | `call …querySelector#0` | `'.combobox-input, .form-ghost'` |
| combobox.ts:1515 | seletor | `call …closest#0` | `'.chip'` |
| datepicker.ts:768 | classe | `assign ….className` | `'visually-hidden'` |
| datepicker.ts:828 | seletor | `call …_element.closest#0` | `'.form-adorn'` |
| datepicker.ts:880 | classe | `array` | `'border'` |
| datepicker.ts:880 | classe | `array` | `'focus-ring'` |
| datepicker.ts:881 | var, dinâmico | `const property` | ``--${prefix}theme-${role}`` |
| datepicker.ts:1393 | classe | `assign ….className` | `'form-text fg-danger'` |
| dialog-base.ts:245 | classe | `return@_getInstantClassName` | `'dialog-instant'` |
| dialog-base.ts:249 | classe | `return@_getStaticClassName` | `'dialog-static'` |
| dialog-base.ts:262 | classe | `call …classList.toggle#0` | `'dialog-no-backdrop'` |
| dialog-base.ts:288 | classe | `call …classList.add#0` | `'hiding'` |
| dialog-base.ts:301 | classe | `call …classList.remove#0` | `'hiding'` |
| dialog-base.ts:301 | classe | `call …classList.remove#1` | `'dialog-no-backdrop'` |
| dialog-base.ts:390 | seletor | `call …find#0` | `'.toast.show'` |
| dialog.ts:91 | seletor | `call …closest#0` | `'dialog.dialog[open]'` |
| drawer.ts:206 | classe | `return@_getInstantClassName` | `'drawer-instant'` |
| drawer.ts:210 | classe | `return@_getStaticClassName` | `'drawer-static'` |
| drawer.ts:224 | seletor | `call …closest#0` | `'.navbar'` |
| drawer.ts:256 | classe | `call …classList.contains#0` | `'drawer-bottom'` |
| drawer.ts:258 | classe | `call …classList.contains#0` | `'drawer-top'` |
| drawer.ts:260 | classe | `call …classList.contains#0` | `'drawer-end'` |
| drawer.ts:275 | seletor | `call …findOne#0` | `'.drawer-header'` |
| menu.ts:206 | classe | `call …contains#0` | `'submenu'` |
| menu.ts:539 | var | `call …style.setProperty#0` | `'--bs-menu-available-width'` |
| menu.ts:540 | var | `call …style.setProperty#0` | `'--bs-menu-available-height'` |
| menu.ts:563 | var | `call …style.removeProperty#0` | `'--bs-menu-available-width'` |
| menu.ts:564 | var | `call …style.removeProperty#0` | `'--bs-menu-available-height'` |
| menu.ts:705 | var | `call …getPropertyValue#0` | `'--bs-menu-stack-submenus'` |
| menu.ts:813 | classe | `assign ….className` | `'menu-item'` |
| menu.ts:1214 | seletor, dinâmico | `call …matches#0` | ``${SELECTOR_DATA_TOGGLE}, .menu-item`` |
| nav-overflow.ts:205 | classe | `assign ….className` | `'nav-item nav-overflow-item'` |
| nav-overflow.ts:209 | classe | `assign ….className` | `'nav-link nav-overflow-toggle'` |
| nav-overflow.ts:222 | classe | `assign ….className` | `'nav-overflow-icon'` |
| nav-overflow.ts:229 | classe | `assign ….className` | `'nav-overflow-text'` |
| nav-overflow.ts:240 | classe, dinâmico | `assign ….className` | ``${CLASS_NAME_OVERFLOW_MENU} menu`` |
| nav-overflow.ts:275 | var, dinâmico | `call getComputedStyle(document.documentElement) .getPropertyValue#0` | ``--bs-breakpoint-${value}`` |
| nav-overflow.ts:439 | classe | `assign ….className` | `'menu-item'` |
| nav-overflow.ts:442 | classe | `call …classList.contains#0` | `'active'` |
| nav-overflow.ts:443 | classe | `call …classList.add#0` | `'active'` |
| nav-overflow.ts:446 | classe | `call …classList.contains#0` | `'disabled'` |
| nav-overflow.ts:447 | classe | `call …classList.add#0` | `'disabled'` |
| popover.ts:35 | html | `prop template` | `'<div class="popover" role="tooltip">'` |
| popover.ts:36 | html | `prop template` | `'<div class="popover-arrow"></div>'` |
| popover.ts:37 | html | `prop template` | `'<h3 class="popover-header"></h3>'` |
| popover.ts:38 | html | `prop template` | `'<div class="popover-body"></div>'` |
| range.ts:233 | classe, dinâmico | `assign ….className` | ``${CLASS_NAME_BUBBLE} tooltip bs-tooltip-top show`` |
| range.ts:239 | classe | `assign ….className` | `'tooltip-arrow'` |
| range.ts:241 | classe | `assign ….className` | `'tooltip-inner'` |
| scrollspy.ts:547 | seletor | `call …closest#0` | `'.menu'` |
| strength.ts:84 | seletor | `call …find#0` | `'.strength-segment'` |
| strength.ts:85 | seletor | `call …findOne#0` | `'.strength-text'` |
| strength.ts:246 | classe | `call …classList.add#0` | `'active'` |
| strength.ts:248 | classe | `call …classList.remove#0` | `'active'` |
| tooltip.ts:120 | html | `prop template` | `'<div class="tooltip" role="tooltip">'` |
| tooltip.ts:121 | html | `prop template` | `'<div class="tooltip-arrow"></div>'` |
| tooltip.ts:122 | html | `prop template` | `'<div class="tooltip-inner"></div>'` |
| tooltip.ts:403 | classe, dinâmico | `call …classList.add#0` | ``bs-${this.constructor.NAME}-auto`` |
| tooltip.ts:460 | classe, dinâmico | `return@_getInstantClassName` | ``${this.constructor.NAME}-instant`` |
| tooltip.ts:515 | seletor, dinâmico | `call …querySelector#0` | ``.${this.constructor.NAME}-arrow`` |
| tooltip.ts:538 | seletor, dinâmico | `call …querySelector#0` | ``.${this.constructor.NAME}-arrow`` |
| util/component-functions.ts:35 | seletor, attr-class, dinâmico | `call …closest#0` | ``.${name}, [class*=":${name}"]`` |
| util/component-functions.ts:63 | seletor, dinâmico | `const selector` | ``${stringSelector}:not(.disabled):not(:disabled)`` |
| util/index.ts:130 | classe | `call …classList.contains#0` | `'disabled'` |

93 literais.

## Apêndice C — homônimos: têm o texto de uma classe, mas não são classe

O transformador tem de deixá-los como estão; cada um vira uma exceção registrada com o motivo.

| arquivo:linha | tipo | contexto | literal |
|---|---|---|---|
| alert.ts:17 | classe | `const NAME` | `'alert'` |
| alert.ts:18 | seletor | `const DATA_KEY` | `'bs.alert'` |
| carousel.ts:18 | classe | `const NAME` | `'carousel'` |
| carousel.ts:19 | seletor | `const DATA_KEY` | `'bs.carousel'` |
| carousel.ts:197 | classe | `cmp ===` | `'visible'` |
| collapse.ts:23 | classe | `const NAME` | `'collapse'` |
| collapse.ts:24 | seletor | `const DATA_KEY` | `'bs.collapse'` |
| combobox.ts:24 | classe | `const NAME` | `'combobox'` |
| combobox.ts:25 | seletor | `const DATA_KEY` | `'bs.combobox'` |
| combobox.ts:579 | classe | `call …_setAttribute#1` | `'placeholder'` |
| combobox.ts:586 | classe | `call …_setAttribute#2` | `'combobox'` |
| combobox.ts:1030 | classe | `cmp ===` | `'disabled'` |
| combobox.ts:1041 | classe | `array` | `'disabled'` |
| combobox.ts:1043 | classe | `array` | `'disabled'` |
| combobox.ts:1057 | classe | `array` | `'disabled'` |
| combobox.ts:1111 | classe | `array` | `'show'` |
| combobox.ts:1128 | classe | `cmp ===` | `'show'` |
| datepicker.ts:517 | classe | `call …_popup.setAttribute#0` | `'popover'` |
| datepicker.ts:518 | classe | `call …_element.setAttribute#1` | `'dialog'` |
| datepicker.ts:522 | classe | `call …_toggleElement.setAttribute#1` | `'dialog'` |
| datepicker.ts:575 | classe | `array` | `'disabled'` |
| datepicker.ts:753 | classe | `assign ….role` | `'dialog'` |
| dialog-base.ts:105 | classe | `call …constructor.eventName#0` | `'show'` |
| dialog-base.ts:391 | seletor | `call …get#1` | `'bs.toast'` |
| dialog-base.ts:453 | classe | `call …closest#0` | `'dialog'` |
| dialog.ts:19 | classe | `const NAME` | `'dialog'` |
| dialog.ts:20 | seletor | `const DATA_KEY` | `'bs.dialog'` |
| drawer.ts:20 | classe | `const NAME` | `'drawer'` |
| drawer.ts:21 | seletor | `const DATA_KEY` | `'bs.drawer'` |
| menu.ts:54 | classe | `const NAME` | `'menu'` |
| menu.ts:55 | seletor | `const DATA_KEY` | `'bs.menu'` |
| menu.ts:558 | classe | `cmp !==` | `'visible'` |
| menu.ts:558 | classe | `cmp !==` | `'visible'` |
| nav-overflow.ts:210 | classe | `call …setAttribute#1` | `'menu'` |
| nav-overflow.ts:446 | classe | `call …hasAttribute#0` | `'disabled'` |
| popover.ts:16 | classe | `const NAME` | `'popover'` |
| scrollspy.ts:115 | classe | `cmp ===` | `'visible'` |
| strength.ts:17 | classe | `const NAME` | `'strength'` |
| strength.ts:18 | seletor | `const DATA_KEY` | `'bs.strength'` |
| toast.ts:16 | classe | `const NAME` | `'toast'` |
| toast.ts:17 | seletor | `const DATA_KEY` | `'bs.toast'` |
| tooltip.ts:44 | classe | `const NAME` | `'tooltip'` |
| tooltip.ts:61 | classe | `const EVENT_SHOW` | `'show'` |
| util/component-functions.ts:21 | classe | `cmp ===` | `'dialog'` |
| util/component-functions.ts:21 | classe | `cmp ===` | `'drawer'` |
| util/index.ts:103 | classe | `cmp ===` | `'visible'` |
| util/index.ts:140 | classe | `call …hasAttribute#0` | `'disabled'` |
| util/index.ts:140 | classe | `call …getAttribute#0` | `'disabled'` |
| util/scroll-lock.ts:75 | classe | `call …closest#0` | `'dialog'` |

49 literais.
