# Nomes das margens negativas (`me--1` → `meN1`)

Achado no teste do pacote no DDSOFT (18/12/2026): os radios da tela de serviços da O.S. saíam por cima do rótulo.

## Causa

O Bootstrap 6 tem as margens negativas `ms--1`, `ms--2`, `me--1`, `me--2` (e as variantes por ponto de quebra).
O `toIdentifier` junta qualquer sequência de separadores, então `me--1` e `me-1` davam o mesmo identificador, `me1`.
O `claim` resolvia a repetição pondo `_` no segundo — e o primeiro a chegar era a negativa. Resultado: em `names.js`,
`me1` era `margin-inline-end: -0.25rem` e a margem certa ficava em `me1_`. Eram 24 identificadores assim.

## Correção

- Em `namesModules`, o `--` antes de número vira `N`: `me--1` → `meN1`, `lg:ms--2` → `lgMsN2`. `me1` volta a ser `me-1`.
- Duas classes com o mesmo identificador passam a ser erro no build, em vez de ganhar `_` em silêncio. (O `_` continua
  só para palavra reservada: `switch_`.)

## Conferido

- `me1` = `.me-1`, `meN1` = `.me--1`; nenhum identificador de classe termina em `_` além de `switch_`.
- `test/rules.mjs` e `test/pack.mjs` passam.

## Prompt original

> investigue os defeitos que listou nos prints
