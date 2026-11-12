# Territórios

Detalhes do módulo; regras gerais no [CLAUDE.md](../CLAUDE.md). Decisões
tomadas em nov/2026; **etapa 1 feita** (migração 028), o resto planejado.

## O que já existe (etapa 1)

- Migração 028: PostGIS no schema `extensions` (onde o PostGIS já estiver
  em `public`, a migração precisa de ajuste: as funções usam
  `extensions.st_*`), `territorios`, servo de territórios (designado pelo
  SS, card "Contas, publicações, territórios e manutenção" da Administração),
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
  administrador da instalação (`/instalacao`, em cada congregação); o card saiu da
  Administração do coordenador. Sem territórios, o mapa abre no município; "Ir para…"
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

- **Quadras e partes internas** (etapa 2b, migração 031): `territorio_divisoes`.
  No urbano chamam-se quadras; no rural, partes (opcionais nos dois; o
  território continua podendo ficar sem divisão). Desenha-se no cartão do
  território ("Nova quadra/parte"; toque numa existente para editar) e o
  banco recorta pelo limite. A **ordem** (setas no cartão) é a sequência
  em que as designações vão passar. Cada casa pertence à divisão que contém
  o seu ponto interno, atribuída pelo banco ao gravar a casa e ao
  salvar/reordenar/excluir divisões. Importação de casas continua por
  território inteiro.
- **Tipo do imóvel** (migração 032): casa (padrão), **moradia de irmão**
  (azul no mapa) ou **Salão do Reino** (verde). Quem edita o território define
  no formulário da casa; o título aparece ao abrir a casa e no mapa (zoom
  alto). As importações entram como casa.
- **"Não visitar"**: só o superintendente de serviço, o servo de territórios e
  os superintendentes de grupo criam ou alteram (`pode_marcar_nao_visitar`);
  os demais da comissão veem a casa marcada mas não mudam. O SG só poderá usar
  quando tiver acesso ao território (etapa seguinte).

## Designação por saída de campo (etapa 3, migração 033)

- **Designação** (`territorio_designacoes`, por saída + semana): a unidade é um
  território inteiro ou uma quadra/parte. Em **Designações → Campo**, todos veem
  "Território 12 · Quadra 3" em cada saída (`territorios_da_semana`); quem designa
  (editores da área Campo, SS, coordenador, servo de territórios) usa **Designar
  territórios da semana** (sequência automática) ou "Alterar" por saída (escolhe o
  território e a quadra, ou volta ao automático / remove).
- **Sequência** (`proxima_unidade`): só territórios do **mesmo tipo do local da saída
  naquela semana** (urbano/rural; `local_da_saida` repete a conta da alternância).
  Dentro do território em andamento, pela **ordem das quadras**; quando todas
  estiverem cobertas, o ciclo fecha (`territorios.ciclo_inicio`,
  `ciclo_concluido_em`) e segue para outro território do tipo: os nunca
  trabalhados primeiro (por número), depois o de ciclo concluído há mais tempo.
  Território sem quadras conta como uma unidade. Unidades já designadas a outra
  saída (sem trabalho registrado, das últimas 3 semanas em diante) não se repetem.
- **A cobertura vem só dos trabalhos concluídos** (`territorio_trabalhos.concluida`),
  nunca das designações: se o dirigente trabalhou outra quadra ou território, o
  designado continua descoberto e volta; o que foi de fato trabalhado conta. Sem
  marcar "concluída", a unidade volta na próxima designação.
- **Dirigente** (`/campo-territorio`, link na saída em Designações → Campo): vê o
  território designado no mapa (`meu_territorio_campo`, `territorio_para_campo`),
  toca nas casas (1 toque = feito, 2 = não encontrado, 3 = limpa), pode marcar o
  restante, e registra (`registrar_trabalho`). Vale na semana da saída e na
  seguinte; o dirigente é o da semana ou, sem ele, o fixo. Comissão e servo de
  territórios também registram. Acesso **só por funções** do banco (as tabelas
  continuam fechadas).
- **"Trabalhei outro território"**: o dirigente escolhe o território (e a quadra
  ou "inteiro"), marca as casas e escreve o **motivo** (obrigatório no banco
  quando território ou quadra diferem do designado; `diferente`).
- Casas "não visitar" não entram no registro e o dirigente nunca as altera.
- **Casas sem observações** (migração 040): o campo livre foi retirado das casas (risco de
  dados sensíveis sobre moradores); o banco zerou o que existia e só aceita nulo
  (`territorio_imoveis_sem_observacao_check`). Território e quadra/parte mantêm o campo.
- **Não houve campo** (migração 040): em `/campo-territorio`, o card "Saídas que você
  dirige" (`minhas_saidas_campo`) deixa o dirigente informar, com um toque e motivo opcional,
  que a saída da semana atual ou da anterior não aconteceu (`registrar_sem_campo`, tabela
  `territorio_sem_campo`). A unidade designada deixa de ficar reservada (volta para a
  sequência), o aviso para registrar o território não sai e a marca some se o trabalho for
  registrado depois; "Desfazer" remove.
- **Atalho no menu**: o item "Registrar território" aparece para o dirigente que tem
  território designado ainda sem trabalho concluído (`temTerritorioParaRegistrar`,
  em `app/(app)/layout.tsx`). **Lembretes**: véspera com o território e aviso após a
  saída para registrar (ver [notificacoes.md](notificacoes.md)).
- **Capitães** (migração 038): o dirigente (ou quem cuida) compartilha com um
  publicador que tenha login uma **quadra/parte** ou **as casas ainda sem marcar**
  (`territorio_compartilhamentos`, até 10 por saída). O capitão vê só essa parte
  (sem observações), marca as casas (`territorio_compartilhamento_casas`) na janela
  do dirigente (semana da saída e a seguinte) e recebe um aviso
  (`territorio_capitao`). As marcas dele aparecem no mapa do dirigente (mescladas em
  `territorio_para_campo`) e entram no registro quando o dirigente salva; quem
  conclui é sempre o dirigente. Trocar o território da saída apaga os
  compartilhamentos. Tabelas fechadas; tudo por funções (`compartilhar_territorio`,
  `meus_compartilhamentos`, `compartilhamento_para_capitao`, `registrar_casas_capitao`…).
  Na tela `/campo-territorio` (seção "Como capitão"; o atalho do menu também vale
  para o capitão).
- **Cartão em PDF** (sem migração): botão "Cartão em PDF" no cartão do território
  (quem edita) e no painel do dirigente. Feito no navegador (`lib/territorios/cartao.ts`):
  o MapLibre desenha o mapa fora da tela (limite, quadras/partes, casas por tipo;
  imagem aérea opcional), vira JPEG e entra num PDF A4 paisagem (pdf-lib) com título,
  tipo, nº de casas, nome das quadras, legenda e atribuição das fontes. Casas
  "não visitar" saem com um **X neutro**, nunca o motivo nem observações. Nada sai do
  aparelho.
- **Uso offline** (sem migração; escopo: o território da saída): botão "Baixar para
  usar sem internet" no painel do dirigente (`campo-territorio/_componentes/offline.tsx`,
  `lib/territorios/offline.ts`). Guarda (1) a cópia do território no IndexedDB
  (`baruk-campo`); (2) o mapa da região no Cache API `baruk-mapa-v1` — estilo,
  ícones, letras mais usadas e até 600 blocos (mapa-base até o zoom 14–17 e imagem
  aérea até 17), que o `public/sw.js` devolve nos pedidos de outros endereços; e
  (3) a página `/campo-territorio` (mensagem `guardar-pagina` ao service worker; só
  em produção). Sem internet o painel usa a cópia e o registro (dirigente ou capitão)
  vai para uma fila no IndexedDB, enviada sozinha quando a conexão volta (aviso no topo
  da tela; se o servidor recusar, o motivo aparece). Letras de faixas de caracteres
  raras e blocos fora da caixa do território não ficam guardados. "Remover do
  aparelho" apaga cópia e mapa. Teste: build de produção, baixar com internet, desligar a rede e recarregar.

## Quem vê e quem edita (migração 034)

- **Edita** (`cuida_territorios_da`): comissão de serviço e servo de territórios.
- **Só vê** (`ve_territorios_da`): **dirigentes de campo** e **superintendentes de
  grupo**. Veem o menu Territórios, o mapa, as quadras/partes, as casas (cor por
  tipo, "não visitar") e o histórico. Não veem as **observações** de território,
  quadra e casa (só quem cuida). Nada de editar; marcar casas como feitas só pelo
  dirigente da saída, na semana dela (`/campo-territorio`).
- **Dirigente de campo** (ficha da pessoa → Designações nas reuniões, interruptor
  "Dirigente de Campo", só o secretário): por padrão todo irmão batizado, menos
  quem é "idoso ou limitado"; repreendido e não habilitado nunca. O banco guarda só a
  exceção (`dirigentes_campo_opcoes`), então mudar sexo, batismo ou situação muda
  o resultado sozinho. É a regra `dirigente_campo` de `pessoa_apta`, que vale
  para o dirigente da saída (semana e fixo) e para o sorteio. Quem deixa de ser
  dirigente sai das saídas desta semana em diante.
- **"Não visitar"**: SS, servo de territórios e SGs marcam e tiram pela casa, mesmo
  sem editar (`definir_nao_visitar`).
- **Histórico** (`historico_territorio`, filtrado no banco): quem só vê recebe os
  trabalhos concluídos como "Feito em dd/mm/aaaa" por quadra/parte, **sem nome**;
  quem cuida recebe o completo (dirigente, saída, casas feitas e não encontradas,
  motivo de ter mudado de território, trabalhos parciais).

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
   2b. Quadras e partes internas (migração 031, feita).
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
