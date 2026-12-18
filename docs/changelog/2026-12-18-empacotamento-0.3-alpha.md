# 2026-12-18 — Empacotamento da 0.3 alpha

## Prompt original

> pode ser o ícone chevron svg, segue com o empacotamento

(A primeira metade é a decisão da seta do menu no DDSOFT, registrada em
`docs/v5-v6-equivalencia.md` junto com a do `btnLight` → `btn-outline` + `theme-secondary`.)

## O que mudou

- **`next/package.json`**: o pacote passa a se chamar `@arijs/bootswatch-ve`, versão
  `0.3.0-alpha.0`, e deixa de ser `private`. `files` (src, bin, vite, solid, dist), `bin`
  (`bootswatch-ve`), `prepack` (roda o build), `sideEffects: ["*.css"]`, e `exports` com os nomes
  sem extensão (`…/hashed/names`, `…/hashed/names/<família>`), com tipos. `bootstrap` e
  `bootswatch` 6.0.0-alpha.2 são `peerDependencies` opcionais: só quem gera o próprio CSS precisa.
- **`next/bin/build.mjs` vira também a CLI**: com alguma opção do gerador (`--scope`, `--prefix`,
  `--class-hash`, `--var-hash`, `--var-prefix`, `--root-name`, `--no-explicit`, `--no-isolate`)
  faz um build só, em `--out`. Os CSS de origem são procurados no projeto de quem chama e depois
  junto do pacote. `--out` passa a ser relativo a quem chama.
- **`next/src/index.d.ts`**: tipos da API do gerador.
- **`next/example/`** e a documentação usam o nome do pacote e os imports sem extensão.
- **`next/test/pack.mjs`** e `test/plugin.mjs --example=<pasta>`.

## Decisões minhas, para revisar

- **Nome**: mantive `@arijs/bootswatch-ve` (é a continuação da 0.2.x no npm), embora a 0.3 não use
  mais vanilla-extract.
- **Local**: o pacote continua em `next/`; a raiz do repositório segue sendo a 0.2.x. Publica-se
  de dentro de `next/`.
- **Não publiquei no npm.**

## Verificação

- `test/pack.mjs`: 13 de 13. `npm pack` gera `arijs-bootswatch-ve-0.3.0-alpha.0.tgz` (2,5 MB;
  17,5 MB aberto; 562 arquivos, sem testes nem exemplo). Instalado numa cópia do exemplo fora do
  repositório: a API, o plugin e os nomes importam pelo nome do pacote; a CLI gera um build
  carimbado com prefixo `x-` e hash para 2 temas; e o teste do plugin passa contra o pacote
  instalado (159 elementos, CSS enxuto = inteiro; 638 KB → 148 KB).
- `test/rules.mjs`: 16 de 16. `test/plugin.mjs` (exemplo local): 8 de 8.
- `test/verify.mjs --quick`: 9.688 elementos, 0 casos com diferença. A verificação completa dos
  28 temas (26.988 elementos, 0 diferenças) rodou antes desta mudança, que não toca no gerador.
- `biome ci next scripts`: limpo.

## Depois: renomeado para `@arijs/bootswatch-scoped`

> Com a retirada do Vanilla-Extract, acho que precisamos renomear o pacote. Ofereça algumas
> sugestões de nomes novos

> vamos com o scoped. Para isso, precisamos configurar o npm para publicar pelo github né?

- Pacote, CLI (`bootswatch-scoped`), exemplo, README e testes passam a usar
  `@arijs/bootswatch-scoped` (livre no npm em 18/12/2026). O que está escrito acima com
  `@arijs/bootswatch-ve` vale com o nome novo; a 0.2.x continua publicada com o nome antigo.
- `.github/workflows/publish-scoped.yml`: publicação por trusted publishing (OIDC) de dentro de
  `next/`, disparada à mão, com `dry_run` ligado por padrão; confere a versão pedida contra o
  `package.json` e usa a dist-tag do pré-release (`alpha`). Roda o build e `test:rules`; os testes
  com navegador ficam fora do CI. O workflow da 0.2.x (`publish.yml`) não foi alterado.
- Verificação: `test/pack.mjs` 13 de 13 com o nome novo; `npm publish --dry-run` local monta
  `@arijs/bootswatch-scoped@0.3.0-alpha.0` (562 arquivos). O workflow em si não rodou: só
  aparece no GitHub depois de estar no branch padrão.
