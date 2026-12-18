# 2026-12-18 — Gerador v6: nenhum estilo implícito (tags voltam a ser classes)

## Prompt original

> O que? As tags voltaram a ser tags?? Não lembro de ter aceito isso, apesar de refatorar o
> código e tirar o Vanilla Extract, não quero meu pacote aplicando nenhum estilo implicitamente

## O erro

No protótipo do gerador (`next/`) os seletores de tag do Bootstrap (`button`, `a`, `h1`…) tinham
ficado como seletores de tag. Isso foi decidido por mim e mencionado de passagem na proposta de
arquitetura, sem aprovação explícita, e contraria a regra central do projeto
(`docs/ve-architecture.md`: "Nothing styles bare elements […] Every visual rule is opt-in").
Na variante `@scope` era pior: qualquer `<a>` ou `<button>` dentro de uma raiz de tema era
estilizado.

## O que mudou

Opção `explicit` do gerador, ligada por padrão e usada nas duas variantes pré-compiladas:

- **Tag → classe de elemento.** `button` → `.el-button` (`elButton` em `names.js`; 55 classes, em
  `names/elements.js`). O seletor gerado é `:where(.el-button):not(_)`: especificidade (0,0,1),
  igual à do seletor de tag. Não precisa de manifesto de divergências, como no 0.2.x, que
  achatava a especificidade.
- **Composto sem classe exige o carimbo.** `*`, `[type=button]`, `[hidden]`, `.table > * > *`: o
  elemento precisa da classe `stamp`. No 0.2.x esses passavam sem escopo algum.
- `[class]` ("tem alguma classe") compara o atributo com as classes do pacote na ordem canônica
  (carimbo, tema, elemento).
- `names.json` ganhou `explicit` e `elements`; `stamp` existe nas duas variantes.

Medido no CSS do Bootstrap: 187 seletores com tag no sujeito, 230 sem classe nem tag, 4.894 com
classe.

## Verificação

- Teste novo em `test/verify.mjs`: a marcação do fixture **sem classe nenhuma**, dentro de uma raiz
  de tema (tema + `vars`), tem de sair igual a uma página sem CSS — descontado o que a raiz repassa
  por herança (custom properties, `color-scheme`, `accent-color`).
- `test/verify.mjs --quick` (temas bootstrap/darkly/sketchy; as 4 configurações; claro e escuro;
  4 níveis aninhados; base por família com o tema antes; e o teste novo): 8.304 elementos, 0
  casos com diferença. Com as classes de elemento e o carimbo aplicados, o estilo computado é o
  do Bootstrap original; sem classe nenhuma, é o de uma página sem CSS.
- `test/utilities.mjs`: 10 de 10.
- `test/verify.mjs` completo (28 temas nas duas variantes pré-compiladas, 3 temas nas duas
  combinações extras; claro e escuro; por família; CSS enxuto; sem classes; 4 níveis aninhados):
  26.988 elementos, 0 casos com diferença. (Rodada feita depois, já com o manifesto regra a regra.)
