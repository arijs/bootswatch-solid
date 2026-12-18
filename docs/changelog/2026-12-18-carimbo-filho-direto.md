# Carimbo: filho ou irmão direto de elemento marcado não precisa

Achado no teste do pacote no DDSOFT (18/12/2026): as linhas das tabelas de cobrança saíam todas com o mesmo fundo.

## Causa

A regra que pinta a célula no Bootstrap 6 é `.table > :not(caption) > * > *`. O gerador punha o carimbo em TODO
composto do seletor, então `<tbody>`, `<tr>` e `<td>` precisavam de classe cada um. No DDSOFT só a `<table>` e a linha
colorida passam pelo `cx`; medido no navegador, as células ficavam transparentes e, carimbadas à mão, ganhavam as cores.
Valia para toda regra com `> *` (63 seletores na base): `.row > *`, `.card-body > *`, `.menu > *`…

## Decisão (Rafael, 18/12/2026: "siga com a opção A")

O composto que não cita classe nem tag fora de `:not()` — `*`, `:not(caption)`, `:last-child`, `[atributo]` — ligado
por `>`, `+` ou `~` a um composto já preso deixa de levar carimbo. Continua opt-in: só alcança filho ou irmão direto
de um elemento que o autor marcou.

O que NÃO muda:

- tag continua virando classe de elemento e levando carimbo (`.table-striped > tbody > tr` exige `el-tbody`, `el-tr`);
- composto que cita classe continua carimbado, inclusive o `:is(.a, .b)` que sai de `[class*=…]`;
- com o combinador descendente (espaço) o carimbo continua — sem ele a regra desceria por subárvores inteiras,
  inclusive a de um tema aninhado;
- o primeiro composto do seletor sempre leva (um `*` sozinho não estiliza nada sem classe).

Vale nos dois modos (`stamped` e `native` com `explicit`). Em `src/transform.mjs`, `stampCompounds` e `namesAClass`.

## Conferido

- `test/stamp.mjs` (novo, `npm run test:stamp`): os seletores esperados, com e sem carimbo.
- `test/rules.mjs`: 16 de 16. `test/verify.mjs --quick`: 9.688 elementos, 0 diferenças.
- A verificação completa dos 28 temas (`test/verify.mjs --theme=…`, em sete partes de quatro temas, porque a rodada única não terminava no contêiner): 0 diferenças em todas as partes, de 8.996 a 9.688 elementos conferidos por parte.

## Prompt original

> siga com a opção A
