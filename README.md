# Homologação visual da Home

Prévia privada da Home de Henriques Marques Engenharia e Tecnologia, exportada a partir do HTML do WordPress. A pasta public contém o site servido, com imagens responsivas, ícones SVG embutidos, fonte Archivo e módulos compilados pelo Vite.

## Atualização local

Com Node.js 22.13 ou superior e o WordPress local em execução, rode `npm ci` uma vez e depois `node export.mjs` neste repositório. O exportador espera o projeto devHenriques como pasta irmã ou aceita seu caminho como argumento. Antes de cada atualização, revise as autorizações no CMS, no manifesto e no controle de conteúdo. Mudanças nas regras de exibição exigem revisão do exportador. Ele compara a árvore Git e o HTML durante a captura e mantém a saída anterior em uma pasta local ignorada pelo Git.

Execute `node check.mjs` com Microsoft Edge instalado para comparar oito larguras de tela. Capturas e resultados ficam em evidence, fora do Git. Para navegar localmente, rode `python -m http.server 8080 --bind 127.0.0.1 --directory public`.

## Escopo da primeira prévia

O layout parte da Home renderizada. Os três cards do Blog são ilustrativos. Dois usam suas imagens autorizadas e o terceiro reserva espaço para uma imagem futura. Os títulos e o botão “Ver todos os artigos” exibem um aviso sobre a versão definitiva. As faixas de indicadores, obras e referências usam espaços ilustrativos para valores e marcas restritos. O módulo de contadores é preservado para dados autorizados. Os botões flutuantes de WhatsApp e de retorno ao topo estão pendentes. O site estático não envia formulários.

## Publicação e operação

O repositório K7-Sites/devhenriques-preview é público. A pasta public contém somente a variante apta ao GitHub. Para a comparação privada, execute `node export.mjs ../devHenriques --private` e `node check.mjs --private`. Os valores demonstrativos e os títulos originais ficam em private-review, ignorada pelo Git. As capturas do WordPress e da prévia também são privadas. Oito marcas com restrições de uso são substituídas nas duas variantes. O projeto na Vercel é devhenriques-preview. A revisão com a mensagem de commit indicada em vercel.json é ignorada pelo build automático enquanto a apresentação comercial estiver bloqueada pelo plano. Para publicar a cópia privada, use apenas um canal privado e valide o acesso em todas as URLs e recursos.

Após aprovar os testes e revisar o diff dos arquivos exportados, faça commit e push em main. Com a integração oficial ativa, o push inicia o deploy. Para rollback, reverta o commit da prévia em main e confira o novo deploy e a proteção. Para desativar, revogue o compartilhamento e suspenda o projeto de prévia na Vercel. Confira também as URLs dos deployments antigos. O projeto não exige alterações no DNS.
