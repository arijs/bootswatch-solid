# 2026-12-18 — Gerador v6: manifesto regra a regra e módulo de variáveis

## Prompt original

Depois da recomendação de sequência (verificação completa → manifesto regra a regra e módulo de
variáveis → plugin Vite e pacote Solid → tabela v5→v6 e migração do DDSOFT) e de três
recomendações (DDSOFT na variante `hashed`; enxugamento regra a regra na base inteira, não só
nos utilitários; plugin e pacote Solid antes da tabela v5→v6):

> aprovo as três recomendações, pode seguir

## O que mudou

- **`next/src/rules.mjs`** substitui `utilities.mjs`. `rulesManifest` lê o CSS já transformado e
  registra, para cada regra, as classes de que ela precisa (por seletor da lista: todas as
  classes do seletor; `:is()`/`:where()`/`:has()` contam como "alguma destas"; `:not()` não
  exige nada; `[class="x y"]` exige x e y). Carimbo, `vars` e classes de tema não contam.
- **`emitRules(manifest, used, { families, references })`** devolve só as regras que as classes
  usadas podem ativar, na ordem e no contexto originais. `@keyframes` e `@property` ficam quando
  uma regra que ficou cita o nome, ou quando nenhuma regra do manifesto cita.
- **`resolveUsed(names, lista)`** aceita nome de origem, classe de elemento (`el-button`), `body`
  ou nome final, e devolve o que não reconheceu em `unknown`.
- **Saída**: `rules/base.json` (a base inteira, cada regra com a sua família) e
  `rules/themes/<tema>.json`. `utilities.json` e `emitUtilities` saíram: os utilitários são
  `emitRules(base, used, { families: ['utilities'] })`.
- **`names/vars.js|.d.ts`**: só as custom properties, com os identificadores que `names.js` já
  usa (`$btnBg`; vieram do trabalho do runtime JS, em outra sessão).

## Limites

- A regra sai inteira: numa lista de seletores em que só um está em uso, os outros vão junto.
- As custom properties declaradas na raiz não são enxugadas (21 KB mínimos na `hashed`).
- Classes montadas em tempo de execução precisam entrar em `used` por conta de quem chama.

## Verificação

- `test/rules.mjs` (substitui `test/utilities.mjs`): 16 de 16. Emitir com todas as classes
  reproduz, regra por regra, cada uma das 65 famílias da base e cada um dos 28 temas, nas duas
  variantes.
- `test/verify.mjs --quick`, com o caso novo "enxuto" (base e tema só com as regras das classes
  do fixture, comparados com o Bootstrap original em claro e escuro): 9.688 elementos, 0 casos
  com diferença, nas 4 configurações. Na `hashed`/darkly: base de 533 KB para 106 KB, tema de
  51 KB para 30 KB.
- `biome ci next scripts`: limpo.
- `test/verify.mjs` completo (28 temas nas duas variantes pré-compiladas, 3 temas nas duas
  combinações extras; claro e escuro; por família; CSS enxuto; sem classes; 4 níveis aninhados):
  26.988 elementos, 0 casos com diferença.
