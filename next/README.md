# @arijs/bootswatch-scoped 0.3 (alpha): Bootstrap 6 + Bootswatch com escopo por tema

Sucede o `@arijs/bootswatch-ve` 0.2.x (vanilla-extract). "Scoped" é o resultado: cada tema
fica delimitado, por `@scope` ou por classes carimbadas.

Gera, a partir do `bootstrap.css` compilado de cada tema (Bootstrap/Bootswatch
`6.0.0-alpha.2`), o CSS de um **tema delimitado**: vários temas convivem na mesma
página, inclusive aninhados, cada um com claro e escuro. Sem vanilla-extract e sem
arquivos intermediários — é uma transformação CSS → CSS (PostCSS).

## O pacote

```bash
npm install @arijs/bootswatch-scoped@alpha
```

| import | o que é |
|---|---|
| `@arijs/bootswatch-scoped/hashed/base/all.css`, `…/hashed/themes/<tema>.css` | CSS pré-compilado, classes carimbadas com hash |
| `@arijs/bootswatch-scoped/scope/…` | o mesmo com `@scope` e os nomes do Bootstrap |
| `@arijs/bootswatch-scoped/hashed/names` (`…/names/<família>`, `…/names/vars`, `…/names/elements`) | os nomes, com tipos |
| `@arijs/bootswatch-scoped/vite` | plugin que enxuga o CSS no build |
| `@arijs/bootswatch-scoped/solid` | provider e `cx` |
| `@arijs/bootswatch-scoped` | o gerador (`createGenerator`, `emitRules`, `createPurger`) |

Para gerar o CSS com as suas regras (prefixo, hash, temas), instale `bootstrap` e
`bootswatch` `6.0.0-alpha.2` no projeto e rode:

```bash
npx bootswatch-scoped --out=src/bsw --scope=stamped --prefix=x- --class-hash --var-hash --theme=bootstrap,darkly
```

Opções: `--scope=native|stamped`, `--prefix=`, `--class-hash`, `--var-hash`,
`--var-prefix=`, `--root-name=`, `--no-explicit`, `--no-isolate`, `--theme=a,b`. Função
de hash própria só pela API. O plugin lê os nomes desse build com
`bootswatch({ names: 'src/bsw/names.json' })`.

O pacote mora em `next/` neste repositório; a raiz ainda é a 0.2.x (vanilla-extract).

## Desenvolvimento

```bash
npm install
```

```bash
npm run build
```

```bash
npm run verify
```

```bash
npm run test:rules
```

```bash
(cd example && npm install) && npm run test:plugin
```

```bash
npm run test:pack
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
| `'native'` | classes do Bootstrap + classe do elemento; o tema vem da raiz | base em `@scope (.vars) to (.vars)`, tema em `@scope (.tema) to (.vars)` |
| `'stamped'` | cada elemento estilizado leva o carimbo genérico e a classe do tema | `:where(.carimbo)` (base) ou `:where(.tema)` (tema) em cada composto de cada seletor |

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
zero.

## Nenhum estilo implícito

O pacote não estiliza elemento nenhum que não carregue uma classe dele. Nos dois
modos de escopo (opção `explicit`, ligada por padrão):

- **Seletor de tag vira classe.** `button { … }` passa a exigir a classe
  `el-button` no elemento (`elButton` em `names.js`; são 55, em
  `names/elements.js`). No CSS: `:where(.el-button):not(_)` — o `:where()` vale zero
  e o `:not(_)`, que casa com tudo, devolve a especificidade (0,0,1) do seletor de
  tag, então a cascata fica idêntica à do Bootstrap.
- **Seletor sem classe nenhuma exige o carimbo.** `*`, `[type=button]`, `[hidden]`:
  o elemento atingido precisa ter a classe `stamp` (`bsw`). No modo carimbado todo
  elemento já tem; no nativo, só quem não tiver outra classe do pacote precisa.
- **Exceção: filho ou irmão direto de um elemento já marcado.** Em
  `.table > :not(caption) > * > *`, `.row > *`, `.card-body > *`, o trecho sem classe
  nem tag depois de `>`, `+` ou `~` não leva carimbo: `<tbody>`, `<tr>` e `<td>` de
  uma `.table` saem estilizados sem classe. Continua sendo opt-in (só alcança quem
  está logo abaixo de um elemento que você marcou). Tag continua virando classe
  (`.table-striped > tbody > tr` exige `el-tbody` e `el-tr`), e com o combinador
  descendente (espaço) o carimbo continua. `test/stamp.mjs` confere.
- **A raiz do tema repassa só herança**: custom properties, `color-scheme` e
  `accent-color` (que estão em `:root` no Bootstrap) ficam na classe `vars`.

`test/verify.mjs` prova os dois lados: com as classes, o estilo é o do Bootstrap; a
mesma marcação sem classe nenhuma, dentro de uma raiz de tema, sai igual a uma
página sem CSS.

`explicit: false` devolve os seletores de tag do Bootstrap. Nenhuma variante
pré-compilada usa.

```js
import { createGenerator, namesModules } from './src/index.mjs'

const gen = createGenerator({ scope: 'native', prefix: 'x-', classHash: meuHash })
// sources: Map tema → CSS compilado; o primeiro é a referência da base
const { files, names, manifest, rules } = gen.build({ sources, sourceAt })
files.get('base/all.css') // Map caminho → CSS
namesModules(names, manifest) // Map caminho → conteúdo (names.js, names/<família>.js, .d.ts)
rules.base // manifesto regra a regra da base; rules.themes.get('darkly'), o do tema
```

## Base + tema

Os temas do Bootswatch são quase iguais entre si: mudam os tokens e pouco mais.
O gerador separa o CSS em duas partes, e cada declaração fica numa só:

- **base** — o que é idêntico em todos os temas do build, com escopo de "qualquer
  tema". Carregada uma vez, não importa quantos temas a página use.
- **tema** — só o que aquele tema tem de próprio, num arquivo por tema.

| (variante `scope`, 28 temas) | tamanho | gzip |
|---|---|---|
| CSS original de um tema | 524 KB | 61 KB |
| `base/all.css` | 468 KB | 52 KB |
| `themes/<tema>.css` | ~100 KB | ~12 KB |

Trocar de tema em runtime é baixar ~12 KB. A soma base + 28 temas cai de 14,5 MB
para 3,2 MB.

A separação é por **declaração**, não por regra: se um tema muda um token de
`.card`, só essa declaração vai para os temas. O que a separação altera é a ordem
relativa entre base e tema dentro de cada `@layer`, e ordem só decide entre regras de
mesma especificidade que mexem na mesma propriedade do mesmo elemento. Toda
declaração da base que possa disputar assim com uma de tema é rebaixada para os
temas (em cadeia); o que sobra na base não depende de vir antes ou depois do tema.

A base é o que os temas **do build** têm em comum: gerar só três temas dá uma base
maior e temas menores. Por isso base e temas de builds diferentes não se misturam.

## Famílias

A base sai também dividida por **família** = o parcial Sass de origem de cada regra
(`_card.scss` → `card`, `forms/_check.scss` → `forms/check`), lido do source map que
vem no pacote do Bootstrap. São 65.

```
dist/<variante>/
  base/all.css                 a base inteira
  base/<família>.css           card.css, forms/check.css, buttons/button.css…
  base/<grupo>.css             content, layout, forms, buttons, helpers
  base/utilities/<parte>.css   base, sm, md, lg, xl, 2xl  (idem layout/grid/)
  themes/<tema>.css
  names.js, names.d.ts, names.json     todos os nomes
  names/<família>.js, .d.ts            as classes de cada família
  manifest.json                famílias, ordem, camadas, classes, tamanhos
  names/elements.js, names/vars.js     classes de elemento; custom properties
  rules/base.json              cada regra da base e as classes de que precisa
  rules/themes/<tema>.json     o mesmo, para o que é próprio do tema
```

- `base/root.css` (tokens comuns) e o `themes/<tema>.css` são sempre necessários.
- Todo arquivo começa com a declaração `@layer colors, config, …;`, então a ordem
  das camadas não depende de qual arquivo carrega primeiro.
- Entre famílias da **mesma** camada a ordem importa: carregue-as na ordem de
  `manifest.order` (é a ordem do Bootstrap). O `themes/<tema>.css` pode vir antes ou
  depois da base.

## Utilitários

São 146 KB da base (2.502 classes); dois terços são as variantes responsivas.

- **Por breakpoint**: `base/utilities/base.css` (47 KB) e um arquivo de ~20 KB por
  breakpoint. Quem não usa `xl:` e `2xl:` não carrega.
- **Sob demanda**: ver "CSS enxuto", abaixo (vale para a base inteira, não só para
  os utilitários).

## CSS enxuto

`rules/base.json` e `rules/themes/<tema>.json` listam cada regra com as classes de
que ela precisa para casar com algum elemento. `emitRules` devolve o CSS só das
regras que as classes usadas podem ativar, na ordem e no contexto (`@layer`,
`@scope`, `@media`) originais:

```js
import { emitRules, resolveUsed } from './src/index.mjs'

// nomes de origem, classes de elemento (`el-button`), `body`, ou já os nomes finais
const { used, unknown } = resolveUsed(names, ['btn-solid', 'theme-primary', 'el-button', 'md:d-flex'])
const theme = emitRules(rules.themes.get('darkly'), used)
const base = emitRules(rules.base, used, { references: theme.css })
emitRules(rules.base, used, { families: ['utilities'] }) // só uma família
```

A conta é conservadora — a regra só sai quando nenhum dos seus seletores pode casar:

| seletor | precisa de |
| --- | --- |
| `.a.b .c` | a, b e c |
| `.a:is(.b, .c)` | a e (b ou c) |
| `.a:not(.b)` | a |
| `[class="x y"]` | x e y |

O carimbo, `vars` e as classes de tema não contam (toda marcação tem). `@keyframes`
e `@property` ficam quando alguma regra que ficou cita o nome (`references` passa o
CSS do tema, que também pode citar os da base). A regra sai inteira: uma lista de
seletores em que só um está em uso leva os outros junto. As custom properties da
raiz não são enxugadas.

No fixture do teste (a marcação de todos os componentes, build de 3 temas): base de 533 KB para
106 KB, tema de 51 KB para 30 KB (`hashed`, darkly). Com 7 nomes, 27 KB; sem classe
nenhuma sobram 21 KB (variáveis, `@font-face`).

`names/vars.js` exporta só as custom properties, com os mesmos identificadores de
`names.js` (`$btnBg` → `--bs-btn-bg`, ou o hash), para escrever `var(${$btnBg})` sem
depender da variante nem importar as classes.

## Plugin Vite

```js
// vite.config
import { bootswatch } from '@arijs/bootswatch-scoped/vite'
plugins: [bootswatch({ variant: 'hashed' })] // ou { names: <names.json do seu build> }
```

O app importa os nomes e o CSS direto do pacote:

```js
import '@arijs/bootswatch-scoped/hashed/base/all.css'
import { btnSolid, elButton } from '@arijs/bootswatch-scoped/hashed/names'
const css = () => import('@arijs/bootswatch-scoped/hashed/themes/darkly.css') // um CSS por tema
```

No build, o plugin procura nos chunks JS e no HTML finais os nomes do pacote que
sobraram do tree-shaking (o import é o sinal de uso) e tira de cada CSS do bundle as
regras do pacote que essas classes não podem ativar (`createPurger`, em
`src/purge.mjs`; mesma conta do "CSS enxuto", e aqui o seletor que não casa sai da
lista). CSS do app não é tocado. O arquivo enxuto ganha o hash do próprio conteúdo no
nome. Em `vite dev` o plugin não faz nada.

- `safelist: ['md:d-flex']` para classe montada em tempo de execução.
- `import * as C from '…/names'` com acesso estático (`C.btn`) é enxugado
  normalmente; com acesso dinâmico (`C[nome]`) todos os nomes ficam no bundle e nada
  é enxugado.
- Com nomes sem hash (variante `scope`), uma palavra comum no código (`row`, `card`)
  conta como classe em uso: enxuga menos, nunca de mais.

## Solid

`@arijs/bootswatch-scoped/solid` é só o elo reativo, sem componentes de UI:

```jsx
import { scope, stamp, vars, body, darklyTheme, elButton, btnSolid } from '…/hashed/names'

<BootswatchProvider names={{ scope, stamp, vars }} theme={darklyTheme /* ou um accessor */}>
  …
</BootswatchProvider>

const { cx, root, theme } = useBootswatch()
<div class={root(body)}>                              {/* carimbo + tema + vars + body */}
  <button class={cx(elButton, btnSolid)}>ok</button>  {/* carimbo + tema + as do botão */}
</div>
```

No modo nativo (`@scope`) o `cx` só junta as classes. Um provider dentro do outro
troca o tema do trecho. O provider não carrega o CSS nem guarda a escolha.

`example/` é um app Solid 2 + Vite 8 com troca de tema, modo claro/escuro e um tema
dentro do outro. `npm run test:plugin` builda o app com e sem o plugin e compara o
estilo computado dos dois no Chromium (638 KB de CSS → 148 KB). `npm run test:pack`
faz `npm pack`, instala o tarball numa cópia do exemplo fora do repositório e roda ali
a API, a CLI e o mesmo teste do plugin.

## Variantes pré-compiladas

`npm run build` grava em `dist/`:

| | `dist/scope/` | `dist/hashed/` |
|---|---|---|
| escopo | `@scope` nativo | classes carimbadas, **sem** `@scope` |
| classes | as do Bootstrap (`btn`) | hash (`b3dbs2z`) |
| custom properties | `--bs-*` | hash (`--b16blqx`) |
| raiz do tema | `bsw-darkly bsw-vars bsw-body` | `stamp darklyTheme vars body` (de `names.js`) |
| cada elemento | classe do elemento (`el-button`) + as do Bootstrap; `stamp` em quem não tiver nenhuma | `stamp` + a classe do tema + a do elemento + as classes |

No modo carimbado a base é de todos os temas, então o carimbo dela é genérico
(`stamp`); as regras do tema continuam presas à classe do tema. Daí as duas classes
por elemento.

Os identificadores de `names.js` são os mesmos nas duas variantes (`btn`,
`mdDrawer`, `darklyTheme`, `vars`, `body`), então trocar de variante é trocar o
caminho do import.

O que `names.js` exporta:

| export | valor |
|---|---|
| `scope` | `'native'` ou `'stamped'`: modo de escopo do CSS |
| `themeClasses` | as classes de todos os temas gerados |
| `vars`, `body` | classes da raiz do tema |
| `stamp` | carimbo genérico; `null` só no nativo com `explicit: false` (sai sempre, para o import valer em qualquer variante) |
| `elements` | tag → classe de elemento (`{ button: 'el-button', … }`), para quem cria elementos por código; `{}` com `explicit: false` |
| `<tema>Theme` | classe de cada tema (`darklyTheme`) |
| classes | `btn`, `mdDrawer` (`md:drawer`), `_2xlDrawer` (`2xl:drawer`) |
| custom properties | `$carouselInterval` (`--bs-carousel-interval`); o `$` não colide com classe |

Os `names/<família>.js` têm só as classes da família, com os mesmos identificadores.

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
- `[class]` ("tem alguma classe") vira "tem alguma além das do pacote": compara o
  atributo inteiro com `carimbo tema elemento` (carimbado) ou `elemento` /
  `carimbo elemento` (nativo). No carimbado essas regras ficam nos temas, porque
  dependem da classe do tema;
- **isolamento entre temas aninhados**: custom properties herdam, então um tema
  dentro de outro enxergaria as que só o de fora declara (ex.: `--bs-heading-font-weight`
  do darkly dentro do bootstrap). Na raiz de cada tema, as vars que os outros temas do
  build declaram e ele não declara na raiz voltam a `initial`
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

Cada variante passa ainda por um caso com a base carregada família por família (na
ordem do manifesto) e o tema ANTES dela, e por outro com o CSS enxuto (só as regras
das classes do fixture), que tem de estilizar igual ao inteiro. `test/rules.mjs`
confere a estrutura do manifesto: emitir com todas as classes reproduz cada arquivo.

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
- `[class]` supõe a **ordem canônica** das classes do pacote no atributo: carimbo,
  tema, elemento, e só depois as demais (é a ordem que um helper `cx` deve gerar).
  Afeta só `a:not([href], [class])` e as regras de `.prose`.
- Elementos criados por biblioteca de terceiros (o calendário do datepicker usa
  `[data-vc=…]`) também precisam do carimbo para serem estilizados.
- A análise que decide o que pode ficar na base é uma heurística para propriedades
  comuns (considera que duas regras podem atingir o mesmo elemento se o sujeito
  compartilha uma classe ou o radical dela, ou se um dos dois não tem classe). O
  verificador de estilo computado é a rede de segurança, e cobre só o fixture.
- Defeito herdado do Bootstrap: `[data-bs-theme=dark] select` casa com qualquer
  ancestral escuro; um bloco claro dentro de um escuro **do mesmo tema** mantém a
  seta escura do `select`. No `@scope` o limite `to (.vars)` corta isso; no
  carimbado, não.
- O fixture cobre conteúdo, formulários e os componentes estáticos; estados que
  dependem do JS (dialog, drawer, menu abertos) ainda não estão no teste.

## Fora deste pacote

A publicação no npm (o pacote está pronto e testado pelo `test:pack`, mas não foi
publicado), a tabela de equivalência v5 → v6 (`docs/v5-v6-equivalencia.md`) e o runtime
JS do Bootstrap 6 (em `arijs/bootstrap`).
