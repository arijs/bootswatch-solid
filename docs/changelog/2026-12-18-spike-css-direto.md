# 2026-12-18 — Spike: backend CSS direto, sem vanilla-extract (v5)

## Prompt original

> faça o spike do transformador CSS→CSS no v5

Contexto: estudo de alternativas ao vanilla-extract antes de migrar para Bootstrap/Bootswatch 6.
A proposta era validar, ainda no v5, que dá para gerar o CSS do pacote direto do
`bootstrap.css` de cada tema, sem os `.css.ts` intermediários e sem o VE.

## Resultado

O CSS direto é **equivalente** ao CSS do `@arijs/bootswatch-ve@0.2.2` publicado, nos 27 temas:

| | |
|---|---|
| temas / arquivos de família | 27 / 783 |
| regras comparadas | 81.802 |
| iguais | 81.802 |
| só num dos lados | 0 |
| nomes na renomeação (classes + vars) | 2.620, bijeção sem conflito |
| tempo, 27 temas | ~21 s (≈10 s de censo único + ≈0,4 s por tema) |
| tamanho das famílias, 27 temas | 8,28 MB (VE: 8,50 MB) |

"Equivalente" = idêntico a menos de uma renomeação consistente de classes e custom properties
(os hashes são outros por construção). O comparador constrói essa renomeação enquanto alinha as
regras e falha se algum par a contradisser; a mesma renomeação vale para os 27 temas.

Controle: alterando um valor (`opacity`) num tema e trocando uma classe por outra em outro, o
comparador acusa as duas regras e o conflito de renomeação.

## O que foi feito

- `scripts/generate-ve-literal/emit.mjs` — o emissor passa a devolver, além do texto TypeScript,
  a lista das mesmas regras em forma neutra (`ir`: seletor com refs `${símbolo}`, declarações em
  CSS cru, at-rules) e exporta `irFamily` (mesma decisão de família do `blockFamily`). A saída VE
  não muda: regenerar `bootstrap` e `darkly` com `--families` não altera nenhum arquivo.
- `scripts/css-direct/backend.mjs` — nomeia símbolos e serializa CSS (123 linhas).
- `scripts/css-direct/build.mjs` — `npm run direct:build` → `dist-direct/themes/<tema>/<família>.css`
  e `dist-direct/contract.json` (símbolo → nome).
- `scripts/css-direct/compare.mjs` — `npm run direct:compare -- --ref=<pacote>/themes`.

Para reproduzir:

```bash
npm pack @arijs/bootswatch-ve@0.2.2 && tar xzf arijs-bootswatch-ve-0.2.2.tgz
npm run direct:build
npm run direct:compare -- --ref=package/themes
```

O spike reaproveita inteiro o "front" do conversor (parser, registro 1:1, manifesto de
divergências, tabela de famílias). Só o "back" foi trocado: em vez de escrever `globalStyle(...)`
para o VE compilar, escreve o CSS.

## Diferenças de comportamento encontradas

**Nomes.** O hash do nome direto depende só do tipo e do símbolo (`sha1("c:btn")`), então tirar ou
reordenar exports não muda o hash de mais ninguém. No VE o hash vem de um contador por arquivo
(foi o que trocou 91 hashes na 0.2.1). Colisão é verificada na geração.

**Ordem das regras condicionais.** O VE move toda regra sob `@media`/`@supports` para o fim do
arquivo da família e funde as de mesmo seletor; o CSS direto mantém a ordem da fonte. O comparador
alinha por contexto para tolerar isso e mede onde a diferença tem efeito (condicional que, na
fonte, vem antes de uma regra simples de mesmo seletor e mesma propriedade). São 3 casos, todos
`.btn` sob `prefers-reduced-motion: reduce`, em `brite`, `materia` e `morph`: o tema redefine
`transition` depois do `transition: none` do Bootstrap. No Bootswatch original (e no CSS direto) o
tema vence e o botão anima mesmo com movimento reduzido; no pacote VE o `transition: none` vence.
O harness de screenshots não cobre esse caso. **Decisão pendente:** fidelidade à fonte ou manter
o comportamento do 0.2.x.

**Ordem das declarações.** O VE emite custom properties antes das demais e `content` antes das
outras props. Não muda o resultado; o comparador normaliza.

**Valores `var()`.** O backend direto troca os nomes com uma substituição só
(`--bs-x` registrada → `--hash`), em qualquer profundidade. O `value-format.mjs` (parser de
`var()` + `fallbackVar`) deixa de ser necessário nesse caminho.

## Achado lateral no pacote 0.2.2

As 13 regras com estilo dos módulos de contract (`frame`, `frameColumn`, … — molduras de demo,
sem scope de tema) saem no `popovers.css`/`tooltips.css`/`utilities.css` de 26 temas, mas em
nenhum CSS do tema `bootstrap`: `frame` (`bx366fq8`) é exportado em `global/index.js` e não tem
regra em `themes/bootstrap/`. É efeito do code-split do Vite, que decide em qual CSS despejar o
módulo compartilhado. Verificado por busca no pacote, não visualmente.

## Fora do escopo do spike

- `scope.css` e `public-vars.css` de cada tema (vêm de `.css.ts` próprios, não do conversor).
- As regras com estilo dos módulos de contract (acima).
- Os entry-points JS/`.d.ts` por família: `contract.json` tem os nomes, falta reparti-los pelas
  famílias como o `build-contract.mjs` faz.
- O playground `ve-project2` continua no VE; para dev/HMR sem VE falta um plugin Vite que sirva o
  CSS direto e os nomes.
- Verificação por screenshots do CSS direto (a equivalência com o CSS do VE, já verificado por
  screenshot, é o argumento; os 3 casos de `prefers-reduced-motion` são a exceção conhecida).
- O parser continua o `@adobe/css-tools` via `walkCssEmitUnits`, que guarda as declarações num
  objeto (propriedade repetida na mesma regra fica só com a última) e só conhece
  `@media`/`@supports`/`@container`. Para o v6 (`@layer`, `@starting-style`, `@property`, classes
  com escape como `md\:drawer`) o front precisa ser revisto de qualquer forma.
