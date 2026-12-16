# Homologação de Henriques Marques (estático)

Exportação estática das páginas do WordPress local do devHenriques (pasta irmã), usada para a homologação com o cliente. O devHenriques é só fonte de leitura.

**O repositório no GitHub é público.** Por isso há duas variantes:

| Variante | Pasta | Git | Conteúdo |
|---|---|---|---|
| Pública | `public/` | versionada | Só mídias `autorizada` do manifesto, o logotipo da empresa e as mídias de `preview-permissions.json`; o restante do conteúdo restrito (`data-local-preview`) é removido |
| Privada | `private-review/` | **fora do Git** (`.gitignore` e `.vercelignore`) | Também as marcas com `presentationPermissions.privateClientReview = permitted` (recriações de CREA-SP, Enel e Corpo de Bombeiros) e o favicon provisório de `private-static/` |

Páginas: Home, Áreas de atuação, os seis serviços, Contato, Blog e os quatro artigos (lista em `ROUTES`, `verify.mjs`). Obras realizadas fica fora (na base local só há registros de TESTE). Links para páginas não exportadas mostram o aviso "Página interna disponível na versão definitiva". O formulário do Contato aparece e pode ser preenchido (com o serviço pré-selecionado por `?servico=`), mas não envia: o `<form>` vira um bloco comum, sem campos técnicos (nonce, token, assinatura) nem script de envio, e "Enviar pedido" mostra "Envio disponível na versão definitiva do site".

## Autorizações específicas da prévia

`preview-permissions.json` registra mídias liberadas **só para esta prévia** (repositório público e endereço sem login), sem alterar o manifesto do devHenriques nem a publicação definitiva no WordPress.

- **2026-12-16:** o responsável autorizou expressamente os arquivos atuais de CREA-SP, Enel e Corpo de Bombeiros (recriações, `temporaria-bloqueada` no manifesto) na faixa "Referências técnicas e institucionais", junto da ABNT, nesta ordem. No site definitivo eles seguem bloqueados até os arquivos oficiais.

## Fluxo

1. Com o WordPress local ativo e o tema compilado: `npm ci`.
2. `npm run export`: exporta as duas variantes da mesma captura. Exige o devHenriques **sem alterações não commitadas**. `node export.mjs --all --allow-dirty` serve só para conferência local: o relatório marca a origem como não reprodutível, e essa saída não deve ser versionada nem publicada.
3. `npm run verify` (as duas variantes) e `npm run check` (navegador: 14 páginas × 390, 768 e 1440 px, comparadas ao WordPress; capturas em `evidence/`).
4. Antes de qualquer push: confirmar a visibilidade do repositório e a integração com a Vercel (abaixo).

## Vercel

O `vercel.json` publica `public/` com `X-Robots-Tag: noindex`. **Desde o commit `0d00d03` não há `ignoreCommand`: todo push na `main` gera deployment na Vercel.** Push só com autorização do responsável. A variante privada nunca vai ao Git; publicá-la exige a CLI, a partir de uma pasta temporária fora do repositório, com a proteção da Vercel ativa. Links de convite, tokens e `.env.local` nunca são versionados.
