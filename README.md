# Homologação visual da Home

Prévia privada da Home de Henriques Marques Engenharia e Tecnologia, exportada a partir do HTML do WordPress. A pasta public contém o site servido, com imagens responsivas, ícones SVG embutidos, fonte Archivo e módulos compilados pelo Vite.

## Atualização local

Com Node.js 22.13 ou superior e o WordPress local em execução, rode `npm ci` uma vez e depois `node export.mjs` neste repositório. O exportador espera o projeto devHenriques como pasta irmã ou aceita seu caminho como argumento. Antes de cada atualização, revise as autorizações no CMS, no manifesto e no controle de conteúdo. Mudanças nas regras de exibição exigem revisão do exportador. Ele compara a árvore Git e o HTML durante a captura e mantém a saída anterior em uma pasta local ignorada pelo Git.

Execute `node check.mjs` com Microsoft Edge instalado para comparar oito larguras de tela. Capturas e resultados ficam em evidence, fora do Git. Para navegar localmente, rode `python -m http.server 8080 --bind 127.0.0.1 --directory public`.

## Escopo da primeira prévia

O layout parte da Home renderizada. Indicadores declarados, referências de uso local, obras restritas e artigos de teste ficam fora da cópia. O módulo de contadores é preservado para dados autorizados. O menu indica páginas internas em desenvolvimento. Os botões flutuantes de WhatsApp e de retorno ao topo estão pendentes. O site estático não envia formulários.

## Publicação e operação

Destino previsto: repositório privado K7-Sites/devhenriques-preview, branch main, projeto Vercel devhenriques-preview, somente no endereço padrão do projeto. Configuração estática em vercel.json. Ative e confira a proteção da Vercel em todas as URLs, inclusive produção e arquivos diretos, antes do primeiro deploy. Noindex e robots.txt complementam o controle de acesso. Entregue o acesso privado ao cliente somente após validar a experiência autenticada e a recusa anônima.

Após aprovar os testes e revisar o diff dos arquivos exportados, faça commit e push em main. Com a integração oficial ativa, o push inicia o deploy. Para rollback, reverta o commit da prévia em main e confira o novo deploy e a proteção. Para desativar, revogue o compartilhamento e suspenda o projeto de prévia na Vercel. Confira também as URLs dos deployments antigos. O projeto não exige alterações no DNS.
