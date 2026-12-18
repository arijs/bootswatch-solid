# 2026-12-18 — Gerador v6: base + tema, famílias e manifesto de utilitários

## Prompt original

> agora faz a divisão do css por família, novamente reavaliando tudo sem se preocupar com
> compatibilidade retroativa, com foco em organização e eficiência - especialmente os utilities
> que sozinhos são >90% do css se não me engano. Proponha um plano e apresente antes de
> implementar

Depois do plano apresentado:

> aprovo base + tema, manifesto agora e plugin depois, um arquivo por parcial

## O que as medições mostraram

- Das 4.715 regras do Bootstrap padrão, 4.557 não são alteradas por nenhum dos 27 temas do
  Bootswatch. Cada tema muda de 15 a 90 regras e acrescenta de 8 a 50.
- No v6 os utilitários são 29% do CSS de um tema (151 KB de 524 KB), não mais de 90%. Dois
  terços deles são as variantes responsivas.
- O `bootstrap.css.map` que vem no pacote do Bootstrap aponta o parcial Sass de origem de cada
  regra. Não foi preciso compilar o Sass (o plano previa isso): o CSS usado continua sendo o
  oficial, byte a byte.

## O que entrou (`next/`)

- `src/split.mjs`
  - `partition()` — separa o CSS dos temas em **base** (idêntico em todos) e **tema** (o resto),
    no grão da **declaração**. Uma análise de ordem rebaixa para os temas toda declaração da base
    que poderia disputar com uma de tema (mesma camada, mesma especificidade, mesmo grupo de
    propriedade, possivelmente o mesmo elemento), em cadeia.
  - `splitFamilies()` — divide a base por família (parcial Sass de origem), com `utilities` e
    `layout/grid` também por breakpoint.
- `src/utilities.mjs` — `utilitiesManifest()` e `emitUtilities()`: CSS só dos utilitários usados.
- `src/index.mjs` — a API passa a ser `createGenerator(opções).build({ sources, sourceAt })`,
  que devolve `files`, `names`, `manifest` e `utilities`. Saíram `scan()`, `theme()` e `names()`.
  `namesModules()` gera `names.js` e um módulo por família.
- `src/transform.mjs` — transforma em pedaços (recebe o conjunto completo de classes e keyframes).
- `bin/build.mjs`, `test/verify.mjs`, `test/utilities.mjs`, `README.md`.

Mudanças de modelo:

- **Escopo da base**: `@scope (.vars) to (.vars)` no modo nativo; carimbo genérico (`stamp`) no
  carimbado. No carimbado cada elemento leva **duas** classes: `stamp` + a do tema. (Decisão
  tomada por mim, a recomendada no plano; a alternativa era a variante com hashes sem base
  compartilhada.)
- Todo arquivo começa com `@layer colors, config, …;`.
- Não entrou a divisão dos utilitários por grupo (`utilities/spacing.css`…), prevista no plano:
  o CSS não diz a que grupo cada classe pertence, e os 47 KB da base dos utilitários são melhor
  resolvidos pela emissão sob demanda. Ficou a divisão por breakpoint.

## Resultado

Build das duas variantes, 28 temas, ~4 s cada:

| | antes (um arquivo por tema) | agora |
|---|---|---|
| CSS de um tema | 524 KB (61 KB gzip) | base 468 KB (52 KB gzip) + tema ~100 KB (~12 KB gzip) |
| 28 temas | 15,2 MB | 3,2 MB (base + temas) |
| trocar de tema | o CSS inteiro | ~12 KB gzip |
| famílias | — | 65 arquivos + 5 agregados + 12 partes por breakpoint |
| 4 utilitários (`emitUtilities`) | 146 KB | 1,2 KB |

A partição: 8.995 declarações na referência, 8.234 iguais em todos os temas, 245 rebaixadas
pela análise de ordem, 7.989 na base. Cerca de 28 KB de cada tema são o reset de isolamento
(`--x: initial`), que comprime bem.

## Verificação

- `test/utilities.mjs`: 10 de 10. Emitir todas as 2.502 classes reproduz `base/utilities.css`
  regra por regra (2.514) nas duas variantes; 4 classes saem em 15 regras; a variante responsiva
  sai dentro do `@media`; classe inexistente volta em `unknown`.
- `test/verify.mjs` completo (estilo computado no Chromium contra o Bootstrap/Bootswatch
  original, claro e escuro): **24.912 elementos, 0 casos com diferença**. Cobre `scope` e
  `hashed` nos 28 temas, `@scope` + prefixo + hash próprio e carimbado + prefixo em 3 temas, e
  em cada configuração 4 níveis de temas aninhados e o caso "base carregada família por família,
  com o tema antes dela".

## Limites

- A análise de ordem é heurística para propriedades comuns (ver README). O verificador cobre o
  fixture, que não tem dialog/drawer/menu abertos.
- A base depende do conjunto de temas do build; base e temas de builds diferentes não se misturam.
- No modo carimbado, as regras `[class]` e `[data-bs-theme=…] x` ficam nos temas (dependem da
  classe do tema).
- Só Chromium.
