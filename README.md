# Homologação visual da Home e dos serviços

Prévia estática gerada a partir do HTML do WordPress local. A variante privada inclui a Home e seis páginas sob `/areas-de-atuacao/`, com os mesmos slugs do WordPress. A variante pública contém apenas a Home elegível. Links para páginas futuras mostram o aviso de versão definitiva. O índice de áreas de atuação aponta para a grade da Home. Nenhum formulário envia dados.

O fluxo também está documentado no projeto WordPress, em `docs/HOMOLOGACAO.md`.

## Arquitetura: duas variantes

| | Variante pública | Variante privada |
|---|---|---|
| Pasta | `public/` | `private-review/` |
| Git | versionada (este repositório é **público**) | **ignorada** (`.gitignore` e `.vercelignore`) |
| Conteúdo restrito | substituído: "Marca ilustrativa", indicadores "—", títulos e resumos ilustrativos no Blog | presente: oito logotipos, cinco contadores, títulos do Blog |
| Publicação | nenhuma (o push não gera deploy) | deployment de **preview** pela Vercel CLI, acessado por link compartilhável |

As duas variantes compartilham o mesmo layout, CSS, JS, fontes, animações e botões flutuantes. Só muda o conteúdo restrito. As duas são geradas pelo `export.mjs`, sem ajustes manuais:

| Arquivo | Função |
|---|---|
| `export.mjs` | Captura a Home do WordPress local e gera `public/` e/ou `private-review/` a partir da mesma captura |
| `verify.mjs` | Verificação de segurança e integridade de uma variante (usada pelo exportador, pelo `check.mjs` e antes de qualquer publicação) |
| `check.mjs` | Comparação visual com o WordPress e testes de interação em oito larguras |
| `private-static/` | Arquivos da variante privada sem origem no WordPress (hoje, o favicon provisório); ignorada pelo Git e pela Vercel |

Backups locais das versões anteriores ficam em `.previous-*` (ignorados pelo Git e pela Vercel).

### Regras do exportador

- **Origem:** exige o devHenriques sem alterações não commitadas e o WordPress local servindo o build atual do tema. Captura o HTML uma vez, gera as variantes pedidas e confere se a origem não mudou durante a captura.
- **Mídia:**
  - a pública só leva imagens com status `autorizada` no manifesto e o logotipo da empresa;
  - a privada também leva as marcas com `presentationPermissions.privateClientReview = permitted`;
  - qualquer outra imagem interrompe a exportação.
- **Variante privada:** mantém os oito logotipos, os cinco contadores com "Dados provisórios", os títulos do Blog sem "[TESTE]" e o aviso "Marcas e vínculos provisórios, sujeitos à aprovação do cliente". Inclui o favicon de `private-static/`.
- **Variante pública:** troca marcas por "Marca ilustrativa", indicadores por "—" e o Blog por textos ilustrativos. Não leva favicon.
- **Saída:** cada variante é escrita numa pasta temporária, verificada pelo `verify.mjs` e só então substitui a anterior, que vira `.previous-*`. Se nada mudou, a saída fica intacta (`"unchanged": true`).
- **Idempotência:** a mesma origem gera bytes idênticos.

### O que o `verify.mjs` reprova

- **Arquivos:**
  - extensão fora da lista;
  - `.env*`, `.vercel`, `.sql`, `.zip`, `.log` ou `.map`;
  - recurso referenciado e ausente;
  - arquivo órfão.
- **Conteúdo:**
  - referência local (`devhenriques.test`, `/wp-content/`, `wp-json`, caminhos do Windows);
  - "[TESTE]" ou "TESTE" visível;
  - possíveis segredos (`_vercel_share`, bypass, tokens da Vercel/GitHub/AWS, chaves privadas, constantes do `wp-config`);
  - formulário no estático.
- **Imagens:** fora das regras de mídia da variante.
- **Pública:** logotipos com imagem, contadores, "Dados provisórios", favicon ou referência a marca restrita.
- **Privada:** menos de 8 logotipos com imagem, menos de 5 contadores, sem favicon ou sem o aviso de marcas provisórias.
- **As duas variantes:** sem os 3 cards do Blog, os 8 espaços de marca, os botões flutuantes (WhatsApp sem link enquanto não houver número), as animações ou o `noindex`.
- **Repositório:** `private-review/`, `private-static/`, `evidence/`, `.vercel/` ou `.env*` rastreados ou fora do `.gitignore`/`.vercelignore`.

## Deploy automático bloqueado

O `vercel.json` define `"ignoreCommand": "exit 0"`. Todo build disparado pela integração com o GitHub é ignorado (aparece como *Canceled* na Vercel), e por isso a variante pública nunca sobrescreve a homologação privada. Só restaure um `ignoreCommand` condicional quando a variante pública puder voltar a ser a publicada.

## Proteção de acesso

- O projeto `devhenriques-preview` usa a **Vercel Authentication em "All Deployments"** (`ssoProtection.deploymentType = "all"`), gratuita em todos os planos desde 09/09/2026. Ela protege os domínios de produção, os deployments de preview e todos os deployments anteriores.
- Visitantes sem login na equipe ou sem link compartilhável são redirecionados ao login da Vercel, inclusive em arquivos avulsos (imagens, CSS, JS).
- Conferência: `npx vercel project protection devhenriques-preview --json` deve mostrar `"deploymentType": "all"`.
- Nunca desative a proteção nem troque para "Standard Protection": nesse modo, os domínios de produção ficam abertos.

## Fluxo de atualização da homologação

Pré-requisitos: Node.js 22.13+, `npm ci` neste repositório, Microsoft Edge (testes), WordPress local em execução e Vercel CLI via `npx vercel`. No Git Bash, chamadas `npx vercel api /...` exigem `MSYS_NO_PATHCONV=1`.

1. **Origem:** implemente e teste no WordPress. Revise as autorizações no CMS, no manifesto de mídia e no controle de conteúdo.
2. **Exportação:** `npm run export` (equivale a `node export.mjs --all`). O backup das variantes anteriores é automático (`.previous-*`). Revise o diff de `public/` e compare `private-review/` com o backup: nada fora do escopo aprovado pode mudar.
3. **Verificação:** `npm run verify`.
4. **Testes locais:** `npm run check`, que roda o `check.mjs` nas duas variantes, mais os testes específicos da mudança. Sirva cada variante com `python -m http.server <porta> --bind 127.0.0.1 --directory <pasta>`.
5. **Variante pública:** confira que o diff só contém `public/` e arquivos de projeto, sem material restrito. Faça commit e push em `main`; o build automático deve aparecer como *Canceled*.
6. **Variante privada:** crie uma pasta temporária **fora do repositório** com:
   - `public/` = cópia de `private-review/`;
   - `vercel.json` = o deste repositório **sem** `ignoreCommand`.

   Rode `npx vercel link --yes --project devhenriques-preview --scope k7-sites`. **Apague o `.env.local`** que o link cria (contém um token OIDC). Rode `node verify.mjs <pasta-temporária>/public private` e, só se aprovado, `npx vercel deploy --yes --target preview`.
7. **Verificação do deployment:** liste os arquivos do deployment (`/v6/deployments/<id>/files`) e confirme que só há o site e o `vercel.json`, sem `.env*` nem `.vercel`.
8. **Link compartilhável:** gere o link para o novo deployment e valide (seção abaixo).
9. **Comunicação:** envie o link novo ao cliente por canal privado. Os links de deployments anteriores continuam válidos até serem revogados.

## Links compartilháveis

O link libera **um** deployment para quem não tem conta na Vercel. É registrado fora deste repositório (público) e enviado ao cliente por canal privado. **Nunca** versione o link com o parâmetro `_vercel_share`, tokens ou credenciais.

- **Gerar:**
  ```bash
  MSYS_NO_PATHCONV=1 npx vercel api "/aliases/<deployment>.vercel.app/protection-bypass" -X PATCH --input - <<< '{}'
  ```
  A chave em `protectionBypass` (escopo `shareable-link`) é o segredo. Link: `https://<deployment>.vercel.app/?_vercel_share=<segredo>`. O campo opcional `ttl` (segundos) define a validade; sem ele, o link não expira. Também pode ser gerado no painel, pelo botão **Share** do deployment.
- **Validar** em sessão anônima (sem cookies):
  - `curl` sem o parâmetro na Home e num arquivo restrito → `302` para `vercel.com/sso-api`;
  - com o parâmetro (`curl -L` com cookie jar) → `200`, e o HTML igual a `private-review/index.html`. A Vercel acrescenta só o script do Toolbar, visível apenas para membros logados;
  - repetir a validação numa janela anônima do navegador;
  - repetir o `302` anônimo nos domínios de produção e nos deployments anteriores.
- **Revogar:**
  ```bash
  MSYS_NO_PATHCONV=1 npx vercel api "/aliases/<deployment>.vercel.app/protection-bypass" -X PATCH --input - <<< '{"revoke":{"secret":"<segredo>","regenerate":false}}'
  ```
  Ou pelo botão **Share** do deployment no painel. Use `"regenerate": true` para trocar o link. Revogue os links de deployments substituídos quando o cliente já tiver o novo.

## Endereço estável

O cliente usa um endereço permanente: `https://devhenriques-preview.vercel.app/`, o alias de produção.

- **Atualização:**
  1. publicar a variante privada como preview e validá-la;
  2. reapontar o alias: `npx vercel alias set <deployment-novo>.vercel.app devhenriques-preview.vercel.app`.
- **Link do cliente:** gerado **uma vez no próprio alias** (`PATCH /aliases/devhenriques-preview.vercel.app/protection-bypass` com `{}`). Testado com um alias temporário: o mesmo link continua válido depois do reapontamento.
- **Cuidado:** não revogue o link de um alias enquanto ele aponta para um deployment cujo link também esteja em uso. Nesse caso, o link do deployment deixou de funcionar no teste.
- **Rollback:** reapontar o alias para o deployment anterior.

**Suspenso no plano Hobby:** os Termos de Serviço da Vercel restringem o Hobby a uso não comercial. Reapontamentos e novas publicações da homologação comercial só voltam com hospedagem compatível.

## Rollback

- **Variante privada:** os deployments anteriores continuam existindo e protegidos. Para voltar, gere (ou reutilize) o link compartilhável do deployment anterior e envie ao cliente. Se ele já tiver sido excluído, refaça o passo 6 a partir do backup `.previous-*-private-review` ou reexporte a partir do commit correspondente do devHenriques.
- **Variante pública:** `git revert` do commit em `main` e push. Não gera deploy.
- **Produção:** não é usada para a homologação e continua protegida. Não promova deployments nem altere o `ignoreCommand` sem decisão registrada.
- **Desativação:** revogue os links compartilháveis. Pausar ou excluir o projeto só com autorização do responsável.

## Restrições de publicação das mídias

- As oito marcas de referências e clientes (Direcional Condomínios, Condo Plaza, Construcompras, SíndicoNet, CREA-SP, Enel, Corpo de Bombeiros e ABNT) estão autorizadas **só para desenvolvimento local e homologação privada com o cliente**. A publicação pública está bloqueada (`presentationPermissions` no manifesto de mídia do devHenriques).
- Os valores dos cinco contadores e os títulos dos artigos do Blog são demonstrativos e ficam só na variante privada.
- Nada de `private-review/`, capturas de `evidence/` ou backups `.previous-*` pode entrar no Git ou num deployment público.
- O exportador só aceita imagens com status `autorizada` no manifesto, além do logotipo da empresa. Uma mídia nova exige autorização registrada no devHenriques antes de entrar em qualquer variante.

## Pendências

- **Favicon:** o arquivo atual é provisório e não tem origem no WordPress. Por isso fica só na variante privada, e a pública responde 404 em `/favicon.ico`. Ele será substituído quando o cliente entregar o logotipo em vetor e o favicon oficial.
- **Deployment privado atual:** foi publicado a partir do patch da etapa 07.15. O conteúdo é o mesmo do exportador novo, com diferença só de serialização do HTML. A próxima publicação já sai do `npm run export`.
