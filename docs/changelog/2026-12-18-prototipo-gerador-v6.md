# 2026-12-18 — Protótipo: gerador de CSS do Bootswatch 6 (`next/`)

## Prompt original

> quero que o projeto ofereça suporte a duas opções:
> 1. prefixo customizável nas classes
> 2. opção de usar hashes ou não - o usuário pode usar a função padrão ou passar sua própria
> (exemplo: `{ classHash: bsveGlobalExport.getClassHash }` - apenas um modelo da estrutura, pode usar
> a nomenclatura que for melhor)
>
> Não lembro se o css exportado pelo projeto usa prefixos ou não, mas além de permitir o usuário
> exportar seu próprio css com suas regras, nosso projeto deve exportar por padrão duas variantes,
> uma com hashes e outra feita para o `@scope`

> Podemos fazer o gerador ter suporte às duas formas, variante com hashes com scope ou classes em
> cada elemento. Mas no css pré-compilado que vamos gerar, a variante com hashes deve usar classes
> carimbadas sem `@scope`.

Contexto: migração para Bootstrap/Bootswatch 6.0 alpha rumo à 0.3 alpha, sem compromisso de
compatibilidade com a 0.2.x ("a melhor arquitetura possível […] mesmo que os consumidores do
projeto tenham que ser reescritos").

## O que entrou

Pasta nova `next/`, independente do build atual (nada do pacote 0.2.x foi alterado):

- `src/names.mjs` — nomes: `prefix`, `classHash`, `varPrefix`, `varHash`; hash padrão estável
  (depende só do nome) e erro em caso de colisão.
- `src/transform.mjs` — transformação CSS → CSS com PostCSS, em dois modos de escopo:
  `native` (`@scope (.tema) to (.vars)`) e `stamped` (`:where(.tema)` em cada composto).
- `src/index.mjs` — `createGenerator(opções)` → `scan()`, `theme()`, `names()`; `namesModule()`.
- `bin/build.mjs` — as duas variantes pré-compiladas: `dist/scope/` e `dist/hashed/`
  (hashes + classes carimbadas, sem `@scope`), com `names.{json,js,d.ts}`.
- `test/verify.mjs` + `test/fixture.html` — comparação de estilo computado no Chromium contra o
  Bootstrap/Bootswatch original.
- `README.md` — opções, variantes, o que a transformação faz e os limites conhecidos.

`biome.json` passa a cobrir `next/{src,bin,test}`.

## Resultado

`npm run verify` (Chromium, estilo computado de cada elemento e de seus `::before`/`::after`,
claro e escuro): **24.220 elementos conferidos, 0 casos com diferença** (~32 min).

| configuração | temas | casos |
|---|---|---|
| `scope` (pré-compilada) | 28 | 56 + 4 níveis aninhados |
| `hashed` (pré-compilada) | 28 | 56 + 4 níveis aninhados |
| `@scope` + prefixo `x-` + hash próprio | 3 | 6 + 4 níveis aninhados |
| carimbado + prefixo `x-` (classes e vars) | 3 | 6 + 4 níveis aninhados |

O verificador pegou defeitos reais durante o desenvolvimento (122 diferenças por tema na
`hashed` antes do tratamento de `[class*=…]`; 35 nos temas aninhados antes do reset de vars).

Build das duas variantes, 28 temas (`bootstrap` + 27 do Bootswatch, incluindo o novo `versa`):

| variante | tamanho | fonte | tempo |
|---|---|---|---|
| `scope` | 15,24 MB | 14,51 MB | ~6 s |
| `hashed` | 15,66 MB | 14,51 MB | ~5 s |

3.579 classes, 1.165 custom properties. Num tema (darkly), com gzip: fonte 60,8 KB,
`scope` 64,1 KB, `hashed` 81,9 KB (hashes comprimem pior que nomes repetidos).

## Achados no caminho

- **`[class*=btn-]`** (e `drawer`, `hstack`, `vstack`, `ratio-`, `table-responsive`, `theme-`): o
  Bootstrap 6 usa seletores por pedaço do nome da classe. Com hash eles deixam de casar. O
  gerador troca por `:is(…)` com as classes do tema que casavam.
- **`[class]`** em `a:not([href], [class])` e nas regras de `.prose`: no modo carimbado todo
  elemento tem classe; virou "alguma classe além do carimbo".
- **Vazamento de custom properties entre temas aninhados**: o darkly declara
  `--bs-heading-font-weight` na raiz e o bootstrap não; um bloco bootstrap dentro de um darkly
  saía com títulos em negrito. Resolvido com o reset `initial` na raiz de cada tema.
- **Dentro de `@scope`**, um seletor sem `:scope` só casa com descendentes da raiz; o atributo
  `data-bs-theme` na própria raiz precisou de um seletor gêmeo `:scope[data-bs-theme=…]`.
- Defeito herdado do Bootstrap (não corrigido): `[data-bs-theme=dark] select` casa com qualquer
  ancestral escuro, mesmo com um bloco claro no meio.

## Não coberto

- Estados que dependem do JS (dialog, drawer, menu abertos) não estão no fixture.
- Só Chromium; o comportamento de `@scope` em Safari e Firefox não foi testado aqui.
- Divisão por família, módulos de nomes por família, CLI/plugin e runtime JS: próximos passos.
