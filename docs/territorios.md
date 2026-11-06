# Territórios

Detalhes do módulo; regras gerais no [CLAUDE.md](../CLAUDE.md). Decisões
tomadas em nov/2026; **etapa 1 feita** (migração 028), o resto planejado.

## O que já existe (etapa 1)

- Migração 028: PostGIS no schema `extensions` (onde o PostGIS já estiver
  em `public`, a migração precisa de ajuste: as funções usam
  `extensions.st_*`), `territorios`, servo de territórios (designado pelo
  SS, card "Contas, publicações e territórios" da Administração),
  `cuida_territorios_da`, `territorios_mapa`, `salvar_territorio` (valida e
  corrige o desenho, devolve os sobrepostos), `excluir_territorio`.
- Tela `/territorios` (menu para a comissão e o servo de territórios;
  `getAcessos().territorios`): mapa MapLibre com os limites, lista, novo,
  editar (vértices com terra-draw; limite com várias partes é redesenhado),
  excluir, aviso de sobreposição. Componente em
  `app/(app)/territorios/_componentes/mapa-territorios.tsx`.
- Mapa: `MAPA_ESTILO_URL` (padrão OpenFreeMap) e satélite opcional
  (`MAPA_SATELITE_URL`, `MAPA_SATELITE_ATRIBUICAO`); `lib/territorios/config.ts`.
- **Localização da congregação** (migração 029): município escolhido numa
  busca com sugestões (API do Photon, `MAPA_BUSCA_URL`, padrão o servidor
  público), só salva um lugar da lista (`app/(app)/_localizacao/`). Define o
  coordenador (card na Administração) ou o administrador da instalação
  (`/instalacao`). Sem territórios, o mapa abre no município; "Ir para…"
  volta a ele.

- **Casas** (etapa 2, migração 030): `territorio_imoveis` (contorno,
  origem, número, observações, "não visitar"). No cartão do território:
  "+ Casa" (retângulo ou retângulo inclinado do terra-draw; toque numa casa
  para editar ou excluir) e "Importar" (`_componentes/casas.tsx`). A
  importação roda no navegador (`lib/territorios/importar.ts`):
  - VIDA: país pela busca reversa do Photon (`paises.ts`, ISO2→ISO3),
    arquivo da célula S2 que cobre o território (lista do bucket +
    `s2-geometry`) e só os blocos de 5 mil linhas cuja caixa cruza a do
    território (`hyparquet`, leitura por trechos; o contorno já vem em
    GeoJSON). Centro do território de Rio do Campo: 4 de 508 blocos, 3,4 MB.
  - OSM: Overpass pela caixa. Depois, centro dentro do limite e área
    mínima (padrão 20 m², tira galpões); prévia tracejada; grava em lotes de
    500 (`importar_imoveis` ignora repetidas e fora do território).
  - Variáveis: `MAPA_VIDA_URL`, `MAPA_OVERPASS_URL` (`.env.example`).

## Decisões

- **Geometria com PostGIS** (extensão padrão do Postgres, não exclusiva do
  Supabase): territórios, quadras e casas como `geometry` (SRID 4326) com
  índice espacial; entrada e saída em GeoJSON.
- **Mapa**: MapLibre GL JS (livre). Endereço das imagens do mapa em variável
  de ambiente (`.env.example`); satélite só com chave configurada, senão
  escondido. Atribuição das fontes sempre visível no mapa.
- **Casas e construções**:
  - Fonte principal: **VIDA** (Google Open Buildings + Microsoft Building
    Footprints combinados; arquivos GeoParquet por país, lidos só no trecho
    do território). Licença ODbL: atribuição no mapa e em `/privacidade`.
  - Opção rápida: OpenStreetMap pela API Overpass.
  - Manual: retângulo (clicar e arrastar) ou marcador, com número e observação.
  - Importação sempre com prévia e confirmação; reimportar não duplica casas.
- **Polígonos dos territórios**: desenho e edição no mapa; aviso de
  sobreposição.

## Acesso (RLS; "não visitar" segue as mesmas regras)

- **Sempre**: comissão de serviço e **servo de territórios** (nova função em
  `servos_designados`).
- **Dirigente da saída de campo** (`designacoes_campo`): o território fica
  aberto no dia da saída ou no período estimado; o banco fecha sozinho.
- **Capitães**: o dirigente compartilha uma parte do território aberto — uma
  quadra desenhada ou um conjunto de casas — pelo mesmo prazo
  (`territorio_compartilhamentos`).

## Importação de mapas antigos

- KML / GeoJSON: importação direta, com prévia.
- Imagem ou foto do cartão impresso: a pessoa **alinha a foto ao mapa** (2–3
  pontos em comum) e desenha o contorno à mão, ou
- **IA** (opcional, `lib/ia/`): com a foto alinhada, a IA traça o contorno do
  território (não as casas) e lê número e ruas para conferir com o mapa. O
  polígono vem como sugestão editável; nada é gravado sem confirmação. Tarefa
  rara (implantação inicial).

## Ordem sugerida

1. Migração: PostGIS, `territorios`, servo de territórios, RLS básica
   (comissão + servo de territórios); tela com mapa e desenho de polígonos.
2. Casas: importação VIDA (e OSM) com prévia; adição manual; "não visitar".
3. Acesso pela saída de campo e compartilhamento com capitães.
4. Importação de mapas antigos (KML, foto alinhada) e leitura por IA.
5. Designações de território (saída/devolução), cartão em PDF, uso offline.

## Imagens aéreas sem chave (conferido em 06/11/2026)

O botão "Satélite" aceita qualquer serviço de tiles raster em
`MAPA_SATELITE_URL`, inclusive **WMS** com `{bbox-epsg-3857}` no lugar da caixa.

- **Santa Catarina — SIGSC (SDE/SC)**: ortofotomosaico RGB do
  aerolevantamento estadual (2010–2012), cerca de 0,5 m por pixel (casas
  nítidas em Rio do Campo; construções novas faltam). WMS 1.3.0 público,
  sem autenticação, HTTPS, CORS liberado; GetCapabilities declara
  `Fees: NONE` e `AccessConstraints: NONE`. Portal: https://sigsc2.ciasc.sc.gov.br/
  ```
  MAPA_SATELITE_URL=https://sigsc.sc.gov.br/sigserver/SIGSC/wms?service=WMS&version=1.3.0&request=GetMap&layers=OrtoRGB-Landsat-2012&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256&format=image/jpeg
  MAPA_SATELITE_ATRIBUICAO=Ortofoto SDE/SC (SIGSC), 2010–2012
  ```
