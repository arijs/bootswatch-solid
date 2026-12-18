# Protótipo: gerador de CSS do Bootswatch 6

Gera, a partir do `bootstrap.css` compilado de cada tema (Bootstrap/Bootswatch
`6.0.0-alpha.2`), o CSS de um **tema delimitado**: vários temas convivem na mesma
página, inclusive aninhados, cada um com claro e escuro. Sem vanilla-extract e sem
arquivos intermediários — é uma transformação CSS → CSS (PostCSS).

```bash
npm install
```

```bash
npm run build
```

```bash
npm run verify
```

`verify` usa o Playwright/Chromium instalado no ambiente (não está nas dependências).

## Os dois eixos

O gerador separa duas decisões que no pacote 0.2.x vinham juntas.

**Nomes** — como se chamam classes, custom properties e keyframes:

| opção | padrão | |
|---|---|---|
| `prefix` | `''` | prefixo das classes e dos keyframes |
| `classHash` | `false` | `true` usa o hash padrão; uma função `(nome, { kind }) => string` usa o seu |
| `varPrefix` | `'bs-'` | prefixo das custom properties (`--bs-x` → `--<varPrefix>x`) |
| `varHash` | `false` | idem `classHash`, para as custom properties |

`kind` é `'class'`, `'scope'` (as classes do próprio pacote: raiz e tema),
`'keyframes'` ou `'var'`. O hash padrão é `'b'` + 6 caracteres de `sha1(kind:nome)`:
depende só do nome, então é **estável** entre temas, builds e versões. Duas origens
que resultem no mesmo nome final param o build com erro de colisão.

**Escopo** — como as regras ficam presas ao tema:

| `scope` | marcação | CSS |
|---|---|---|
| `'native'` | a do Bootstrap; só a raiz do tema leva classes | regras dentro de `@scope (.tema) to (.vars)` |
| `'stamped'` | cada elemento estilizado leva também a classe do tema | `:where(.tema)` em cada composto de cada seletor |

Nos dois, a **raiz do tema** é um elemento com a classe do tema **e** a classe
`vars`:

```html
<div class="bsw-darkly bsw-vars bsw-body" data-bs-theme="dark">…</div>
```

| classe | nome de origem | recebe |
|---|---|---|
| tema | `bsw-<tema>` | nada por si só: é só o escopo (e, no modo carimbado, o carimbo de cada elemento) |
| `vars` | `bsw-vars` | o que era de `:root`/`:host` — as custom properties do tema. Obrigatória na raiz: é ela que marca onde um tema começa (e onde o de fora termina) |
| `body` | `bsw-body` | o que era de `html`/`body` — fundo, cor, fonte, margem. Opcional: sem ela o bloco tem as variáveis do tema sem o estilo de página |

As variáveis ficam em `.tema.vars`, nunca direto em `.tema`. `vars` e `body` são as
mesmas classes para todos os temas; quem muda de um tema para outro é a classe do tema.
O modo claro/escuro é o
atributo `data-bs-theme` do próprio Bootstrap, na raiz ou em qualquer descendente.
Nenhum modo altera a especificidade das regras: `@scope` não soma e `:where()` vale
zero. As tags continuam tags (não há mais classes `el*`).

```js
import { createGenerator, namesModule } from './src/index.mjs'

const gen = createGenerator({ scope: 'native', prefix: 'x-', classHash: meuHash })
for (const css of fontes.values()) gen.scan(css) // todos os temas que vão conviver
const { css, scopeClass } = gen.theme('darkly', fontes.get('darkly'))
const names = gen.names() // { root: { vars, body }, themes, classes, vars, keyframes }
const { js, dts } = namesModule(names) // export const btn = "…"
```

## Variantes pré-compiladas

`npm run build` grava em `dist/`:

| | `dist/scope/` | `dist/hashed/` |
|---|---|---|
| escopo | `@scope` nativo | classes carimbadas, **sem** `@scope` |
| classes | as do Bootstrap (`btn`) | hash (`b3dbs2z`) |
| custom properties | `--bs-*` | hash (`--b16blqx`) |
| uso | HTML do Bootstrap dentro de `<div class="bsw-darkly bsw-vars bsw-body">` | `names.js` + a classe do tema em cada elemento |

Cada pasta traz `<tema>.css` (28 temas: `bootstrap` + 27 do Bootswatch) e
`names.{json,js,d.ts}`. Os identificadores de `names.js` são os mesmos nas duas
(`btn`, `mdDrawer`, `darklyTheme`, `vars`, `body`), então trocar de variante é trocar o
caminho do import.

O que `names.js` exporta:

| export | valor |
|---|---|
| `scope` | `'native'` ou `'stamped'`: modo de escopo do CSS |
| `themeClasses` | as classes de todos os temas gerados |
| `vars`, `body` | classes da raiz do tema |
| `<tema>Theme` | classe de cada tema (`darklyTheme`) |
| classes | `btn`, `mdDrawer` (`md:drawer`), `_2xlDrawer` (`2xl:drawer`) |
| custom properties | `$carouselInterval` (`--bs-carousel-interval`); o `$` não colide com classe |

Um identificador que seja palavra reservada do JS ganha `_` no fim (`.switch` →
`switch_`), como um identificador repetido. Duas custom properties com o mesmo
identificador são erro.

A opção `extraClasses` do gerador dá nome final a classes que nenhum CSS declara. O build
passa `RUNTIME_CLASSES`: as classes que o runtime JS do Bootstrap 6 usa só por JS
(`carousel-item-clone`, `is-fixed`, `nav-overflow-*`, `pointer-event`). O runtime gerado mora em
`arijs/bootstrap`, pasta `bootstrap-runtime/` (branch `claude/epic-fermi-s50nu8`); os testes
de lá conferem que a lista é exatamente a que o JS usa.

## O que a transformação faz

- renomeia classes, `--bs-*` (declarações, `var()`, `@property`) e `@keyframes`
  (definição e referências em `animation*` e em custom properties de animação);
- `:root`/`:host` viram a classe `vars` da raiz do tema; `html`/`body` viram a
  classe `body` (com especificidade zero);
- `[class*=btn-]` e afins casam pelo texto do atributo, que muda com a renomeação:
  viram `:is(.a, .b, …)` com as classes do tema que casavam (mesma especificidade).
  Sem renomeação ficam como estão;
- `[class]` ("tem alguma classe"), no modo carimbado, vira "tem alguma além do
  carimbo" (`:not([class="tema"])`);
- **isolamento entre temas aninhados**: custom properties herdam, então um tema
  dentro de outro enxergaria as que só o de fora declara (ex.: `--bs-heading-font-weight`
  do darkly dentro do bootstrap). Na raiz de cada tema, as vars que os temas
  registrados com `scan()` declaram e ele não declara na raiz voltam a `initial`
  (em `.tema.vars`)
  — na camada `@layer` mais fraca e com especificidade zero. Desliga com
  `isolate: false`;
- `@charset`, `@import`, `@property`, `@font-face` e `@keyframes` ficam fora do
  `@scope`; as camadas `@layer` são preservadas.

## Verificação

`test/verify.mjs` abre no Chromium a mesma marcação (`test/fixture.html`) com o
Bootstrap original e com o CSS gerado e compara o **estilo computado** de cada
elemento e de seus `::before`/`::after` (todas as propriedades, mais as custom
properties pelo nome de origem), em claro e escuro. Confere as duas variantes
pré-compiladas em todos os temas, duas combinações que só o gerador produz
(`@scope` + prefixo + hash próprio; carimbado + prefixo) e quatro temas aninhados,
em que cada bloco tem de sair igual ao seu tema sozinho.

Opções: `--theme=a,b`, `--quick` (3 temas), `--config=<nome>`, `--max=<n>`.

## Limites conhecidos

- **Suporte a `@scope`**: Chrome 118, Safari 17.4, Firefox 146. Segundo o MDN, o
  Safari 26.0–26.3 não aplica regras de `@scope` em `<input>`/`<textarea>`
  (corrigido no 26.4). A variante carimbada não depende de `@scope`.
- **`rem`** continua relativo ao `<html>` da página, não à raiz do tema.
- **Nomes de `@layer`** (`reboot`, `components`…) são globais e iguais em todos os
  temas. É o que mantém a ordem das camadas coerente entre temas.
- **Elementos inseridos fora da raiz** (tooltip no `<body>`, por exemplo) ficam sem
  tema: precisam ser inseridos dentro da raiz, ou o contêiner levar as classes dela.
- `[class*=…]` renomeado só conhece as classes do CSS do tema: uma classe própria
  como `btn-minha` deixa de casar com `[class*=btn-]`.
- `[class]` no modo carimbado supõe que o elemento sem outras classes tem
  exatamente `class="<tema>"`.
- Defeito herdado do Bootstrap: `[data-bs-theme=dark] select` casa com qualquer
  ancestral escuro; um bloco claro dentro de um escuro **do mesmo tema** mantém a
  seta escura do `select`. No `@scope` o limite `to (.vars)` corta isso; no
  carimbado, não.
- O fixture cobre conteúdo, formulários e os componentes estáticos; estados que
  dependem do JS (dialog, drawer, menu abertos) ainda não estão no teste.

## Fora deste protótipo

Divisão do CSS por família de componente, módulos de nomes por família, CLI/plugin
de build para gerar com prefixo e hash próprios, e o runtime JS do Bootstrap 6.
