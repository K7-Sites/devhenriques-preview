# Homologação visual da Home

Prévia privada da Home de Henriques Marques Engenharia e Tecnologia, exportada a partir do HTML do WordPress. A pasta public contém o site servido, com imagens responsivas, ícones SVG embutidos, fonte Archivo e módulos compilados pelo Vite.

## Atualização local

Com Node.js 22.13 ou superior e o WordPress local em execução, rode `npm ci` uma vez e depois `node export.mjs` neste repositório. O exportador espera o projeto devHenriques como pasta irmã ou aceita seu caminho como argumento. Antes de cada atualização, revise as autorizações no CMS, no manifesto e no controle de conteúdo. Mudanças nas regras de exibição exigem revisão do exportador. Ele compara a árvore Git e o HTML durante a captura e mantém a saída anterior em uma pasta local ignorada pelo Git.

Execute `node check.mjs` com Microsoft Edge instalado para comparar oito larguras de tela. Capturas e resultados ficam em evidence, fora do Git. Para navegar localmente, rode `python -m http.server 8080 --bind 127.0.0.1 --directory public`.

## Escopo da primeira prévia

O layout parte da Home renderizada. Os três cards do Blog são ilustrativos. Dois usam suas imagens autorizadas e o terceiro reserva espaço para uma imagem futura. Os títulos e o botão “Ver todos os artigos” exibem um aviso sobre a versão definitiva. As faixas de indicadores, obras e referências usam espaços ilustrativos para valores e marcas restritos. O módulo de contadores é preservado para dados autorizados. O site estático não envia formulários.

## Botões flutuantes (etapas 07.15 e 07.15.1)

O retorno ao topo e a prévia do WhatsApp foram aplicados como patch sobre as duas variantes publicadas, sem reexportar, para preservar os ajustes manuais da variante privada. O WhatsApp aparece só como prévia sem link (`role="img"`), porque o número comercial ainda não foi cadastrado. O patch trouxe a marcação do WordPress local, as variáveis `--wp--preset--color--whatsapp` e `--wp--custom--z--floating`, o CSS e o `main` do build atual e o chunk `floating`. O `export.mjs` continua com as impressões da versão anterior. Uma nova exportação exige revisar as impressões e reaplicar os ajustes manuais da variante privada.

## Publicação e operação

O repositório K7-Sites/devhenriques-preview é público. A pasta public contém somente a variante apta ao GitHub. Para a comparação privada, execute `node export.mjs ../devHenriques --private` e `node check.mjs --private`. Os valores demonstrativos e os títulos originais ficam em private-review, ignorada pelo Git. As capturas do WordPress e da prévia também são privadas. Oito marcas com restrições de uso são substituídas nas duas variantes. O projeto na Vercel é devhenriques-preview. O `ignoreCommand` de vercel.json é `exit 0`: nenhum push gera deploy automático, para que a variante pública não sobrescreva a homologação privada publicada pela CLI. Para publicar a cópia privada, use apenas um canal privado e valide o acesso em todas as URLs e recursos.

Após aprovar os testes e revisar o diff dos arquivos exportados, faça commit e push em main. O push não inicia deploy enquanto o `ignoreCommand` estiver em `exit 0`; restaure a regra anterior só quando a variante pública puder voltar a ser a publicada. Para rollback, reverta o commit da prévia em main e confira o novo deploy e a proteção. Para desativar, revogue o compartilhamento e suspenda o projeto de prévia na Vercel. Confira também as URLs dos deployments antigos. O projeto não exige alterações no DNS.
