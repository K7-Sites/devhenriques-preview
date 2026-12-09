# Homologação visual da Home

Prévia estática da Home de Henriques Marques Engenharia e Tecnologia, gerada a partir do HTML do WordPress local (projeto devHenriques, pasta irmã). Serve só para a homologação visual com o cliente: não envia formulários e as páginas internas exibem um aviso de "versão definitiva".

O fluxo também está documentado no projeto WordPress, em `docs/HOMOLOGACAO.md`.

## Arquitetura: duas variantes

| | Variante pública | Variante privada |
|---|---|---|
| Pasta | `public/` | `private-review/` |
| Git | versionada (este repositório é **público**) | **ignorada** (`.gitignore` e `.vercelignore`) |
| Conteúdo restrito | substituído: "Marca ilustrativa", indicadores "—", títulos e resumos ilustrativos no Blog | presente: oito logotipos, cinco contadores, títulos do Blog |
| Publicação | nenhuma (o push não gera deploy) | deployment de **preview** pela Vercel CLI, acessado por link compartilhável |

As duas variantes compartilham o mesmo layout, CSS, JS, fontes e animações. Só muda o conteúdo restrito. A variante privada também tem ajustes manuais feitos depois da exportação (logotipos e favicon), então **não pode ser regenerada só com o `export.mjs`** (ver "Pendências").

Backups locais das versões anteriores ficam em `.previous-*` (ignorados pelo Git e pela Vercel).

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
2. **Backup:** copie `public/` e `private-review/` para `.previous-<timestamp>-*`.
3. **Aplicação:** enquanto o exportador estiver pendente, aplique só a mudança aprovada como patch sobre as duas variantes. Use a marcação do HTML do WordPress, as variáveis de token novas e os bundles do build atual (`assets/dist`), removendo os bundles substituídos. Revise o diff: nada fora do escopo pode mudar.
4. **Testes locais:** `node check.mjs` e `node check.mjs --private`, mais os testes específicos da mudança. Sirva cada variante com `python -m http.server <porta> --bind 127.0.0.1 --directory <pasta>`.
5. **Variante pública:** confira que o diff só contém `public/` e arquivos de projeto, sem material restrito. Faça commit e push em `main`; o build automático deve aparecer como *Canceled*.
6. **Variante privada:** crie uma pasta temporária **fora do repositório** com:
   - `public/` = cópia de `private-review/`;
   - `vercel.json` = o deste repositório **sem** `ignoreCommand`.

   Rode `npx vercel link --yes --project devhenriques-preview --scope k7-sites`. **Apague o `.env.local`** que o link cria (contém um token OIDC). Depois rode `npx vercel deploy --yes --target preview`.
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

## Rollback

- **Variante privada:** os deployments anteriores continuam existindo e protegidos. Para voltar, gere (ou reutilize) o link compartilhável do deployment anterior e envie ao cliente. Se ele já tiver sido excluído, refaça o passo 6 a partir do backup `.previous-*-private-review`.
- **Variante pública:** `git revert` do commit em `main` e push. Não gera deploy.
- **Produção:** não é usada para a homologação e continua protegida. Não promova deployments nem altere o `ignoreCommand` sem decisão registrada.
- **Desativação:** revogue os links compartilháveis. Pausar ou excluir o projeto só com autorização do responsável.

## Restrições de publicação das mídias

- As oito marcas de referências e clientes (Direcional Condomínios, Condo Plaza, Construcompras, SíndicoNet, CREA-SP, Enel, Corpo de Bombeiros e ABNT) estão autorizadas **só para desenvolvimento local e homologação privada com o cliente**. A publicação pública está bloqueada (`presentationPermissions` no manifesto de mídia do devHenriques).
- Os valores dos cinco contadores e os títulos dos artigos do Blog são demonstrativos e ficam só na variante privada.
- Nada de `private-review/`, capturas de `evidence/` ou backups `.previous-*` pode entrar no Git ou num deployment público.
- O exportador só aceita imagens com status `autorizada` no manifesto, além do logotipo da empresa. Uma mídia nova exige autorização registrada no devHenriques antes de entrar em qualquer variante.

## Pendências

- **`export.mjs`:** está preso às impressões digitais da origem anterior aos botões flutuantes e recusa a origem atual. Além disso, não reproduz os ajustes manuais da variante privada (logotipos e favicon). Antes de uma nova exportação: atualizar as impressões após revisão e incorporar ao exportador os ajustes da variante privada, para não perdê-los.
- **`check.mjs`:**
  - exige zero imagens nos logotipos nas duas variantes e falha na privada, que tem as oito imagens autorizadas; a asserção precisa depender da variante;
  - não cobre os botões flutuantes (visibilidade após ~400px, rolagem suave, teclado, prévia do WhatsApp sem link, sobreposição no rodapé).
- **Favicon:** existe só na variante privada. A variante pública responde 404 em `/favicon.ico` (pré-existente).
