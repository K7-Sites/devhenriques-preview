# Homologação privada de Henriques Marques

Este repositório privado entrega uma única apresentação completa em `public/`. Inclui a Home e seis serviços sob `/areas-de-atuacao/`. O nome da pasta é uma convenção da hospedagem. O acesso aos arquivos, inclusive imagens e URLs alternativas, deve ser protegido antes de publicar.

Com o WordPress local ativo na pasta irmã devHenriques, instale as dependências com `npm ci`. Execute `npm run export`, `npm run verify` e `npm run check`. Para revisão local, sirva `public/` por HTTP. Confira no GitHub que o repositório continua privado antes de fazer commit e push na main. Capturas, cópias anteriores e credenciais ficam fora do Git.

A integração da Vercel permanece com builds por push suspensos pela ADR-076. Em hospedagem compatível, sirva somente `public/`, mantenha noindex e teste a Home, os seis slugs, o acesso por convite e a recusa anônima para HTML e mídia. Links de convite são entregues separadamente e não são versionados.
