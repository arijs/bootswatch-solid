# 2026-12-18 — Gerador v6: variáveis do tema na classe `vars`

## Prompt original

> as variáveis dos temas devem ficar separadas numa classe "vars" como era antes, mesmo que o html
> seja obrigado a inserir ela em cada raiz de tema `<foo class="tema vars ...">`, e não direto na
> classe do tema

## O que mudou

No protótipo (`next/`), a raiz de um tema deixou de ser `.bsw.bsw-<tema>` (uma classe "raiz"
que acumulava variáveis e estilo de página). Agora são três classes, como no modelo 0.2.x
(`scope` + `vars` + `body`):

```html
<div class="bsw-darkly bsw-vars bsw-body" data-bs-theme="dark">…</div>
```

| classe | recebe | |
|---|---|---|
| `bsw-<tema>` | nada por si só | escopo do tema (e carimbo de cada elemento, no modo carimbado) |
| `bsw-vars` | o que era de `:root`/`:host`: as custom properties | obrigatória na raiz; marca onde o tema começa |
| `bsw-body` | o que era de `html`/`body`: fundo, cor, fonte, margem | opcional |

- As variáveis ficam em `.tema.vars` — `:where(:scope).vars` dentro do `@scope`, `.vars:where(.tema)`
  no modo carimbado —, com a mesma especificidade de `:root` (0,1,0).
- O limite do `@scope` passou a ser `to (.vars)`.
- As regras de `html`/`body` têm especificidade zero nos dois modos (antes, no `@scope`, subiam
  para a de `:scope`).
- O reset de isolamento entre temas aninhados também vai em `.tema.vars`.
- `gen.names()` devolve `root: { vars, body }`; `names.js` exporta `vars` e `body` (saiu `root`).
  `vars` e `body` passam a ser nomes de tema reservados.
- As declarações de `:root` que não são variáveis (`font-size`, `color-scheme`, `:root.dialog-open`)
  acompanham a classe `vars`.

## Verificação

- Rodada rápida (`--quick`, temas bootstrap/darkly/sketchy, as 4 configurações, claro e escuro,
  mais 4 níveis aninhados cada): 6.920 elementos, 0 casos com diferença.
- Raiz do darkly escuro, nas duas variantes pré-compiladas: com `tema vars body` o fundo, a cor e
  a fonte batem com o `<body>` do Bootswatch original; com `tema vars` as variáveis existem e o
  estilo de página não é aplicado; só com `tema`, nem as variáveis.
- Verificação completa das duas variantes pré-compiladas (`scope` e `hashed`), 28 temas, claro e
  escuro, mais 4 níveis aninhados cada: 20.760 elementos, 0 casos com diferença.
