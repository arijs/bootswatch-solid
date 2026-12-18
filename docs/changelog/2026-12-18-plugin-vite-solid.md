# 2026-12-18 — Gerador v6: plugin Vite, helper Solid e app de exemplo

## Prompt original

Mesma aprovação do registro `2026-12-18-manifesto-regra-a-regra.md` (sequência: manifesto →
plugin Vite e pacote Solid → tabela v5→v6 e migração do DDSOFT):

> aprovo as três recomendações, pode seguir

## O que mudou

- **`next/src/purge.mjs`** — `createPurger(names, { safelist })`: `scan(textos)` acha os nomes
  finais do pacote no JS/HTML do bundle; `purge(css[], used, { references })` tira de CSS já
  empacotado (minificado, misturado com CSS do app) as regras do pacote que as classes usadas não
  podem ativar. Usa a mesma conta do manifesto (`clausesOf`, de `rules.mjs`), e aqui o seletor
  que não casa sai da lista. Só classes do pacote contam como exigência.
- **`next/vite/index.mjs`** — `bootswatch({ variant, names, safelist, disabled })`. Só no build,
  em `generateBundle` (`post`): enxuga todos os CSS do bundle e troca o hash do nome pelo do
  conteúdo enxuto (mesma técnica do `bootswatchPurge` da 0.2.x, incluindo `__vite__mapDeps`,
  `viteMetadata.importedCss` e o HTML).
- **`next/solid/index.js`** — `BootswatchProvider({ names: { scope, stamp, vars }, theme })` e
  `useBootswatch()` → `{ theme, cx, root }`. Carimbado: `cx` põe carimbo + tema na frente; nativo:
  só junta. Sem JSX, roda em Solid 1.x e 2.
- **`next/example/`** — app Solid 2.0.5 + Vite 8 (a pilha do DDSOFT) na variante `hashed`: troca
  de tema por `import()` dinâmico, claro/escuro, um tema dentro do outro.
- `next/package.json`: `exports` (`.`, `./vite`, `./solid`, `./hashed/*`, `./scope/*`).

O manifesto (`rules/*.json` + `emitRules`) continua sendo o caminho para quem gera o CSS fora do
Vite; o plugin não o usa, porque o CSS que chega ao `generateBundle` já foi juntado e minificado
pelo Vite e não corresponde mais a um arquivo do pacote.

## Limites

- Acesso dinâmico aos nomes (`C[nome]`) mantém todos no bundle: nada é enxugado.
- Com nomes sem hash, palavras comuns do código contam como classe em uso (enxuga menos).
- No Solid 2 o renderizador é `@solidjs/web` (não `solid-js/web`).
- Observado no teste: se o `@import` de fontes de um tema falha (rede bloqueada), o `import()`
  do CSS do tema não resolve. Não é do plugin; vale para qualquer CSS com `@import` externo.

## Verificação

- `test/plugin.mjs`: builda `example/` com e sem o plugin e compara, no Chromium, o estilo
  computado de todos os elementos (e `::before`/`::after`) entre os dois, no tema inicial, depois
  de trocar para darkly e depois de ligar o modo escuro: 159 elementos, 0 diferenças; 8 de 8
  checagens, repetido 8 vezes. CSS do build: 638 KB → 148 KB (base 405 → 47 KB; tema ~82 → ~34 KB).
  As fontes da web são respondidas com CSS vazio dos dois lados; antes disso a
  primeira de duas rodadas falhou por 1px de altura.
- `test/rules.mjs`: 16 de 16. `biome ci next scripts`: limpo.
- `test/verify.mjs` completo (28 temas nas duas variantes pré-compiladas, 3 temas nas duas
  combinações extras; claro e escuro; por família; CSS enxuto; sem classes; 4 níveis aninhados):
  26.988 elementos, 0 casos com diferença.
