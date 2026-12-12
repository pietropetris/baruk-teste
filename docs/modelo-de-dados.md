# Modelo de dados

Detalhes do módulo; regras gerais no [CLAUDE.md](../CLAUDE.md).


- `congregacoes` — id = número oficial; `localizacao_*` (migração 029): município
  escolhido na busca de lugares (nome, ponto e caixa para o mapa), definido
  pelo coordenador ou pelo administrador da instalação.
- `pessoas` — toda pessoa da congregação, **com ou sem login**
  (`usuario_id` opcional → `auth.users`). `designacao` (publicador/servo/ancião),
  `pioneiro_regular` | `pioneiro_especial` | `missionario_campo` (excludentes),
  `funcoes` (secretario, coordenador, superintendente_servico — só mudam pelas
  funções da Administração, ver abaixo), dados do S-21 (sexo, esperança, datas),
  `ativo` (false = **cadastro desativado**, ex.: mudou-se).
- `contatos` — telefone, endereço (com `endereco_atualizado_em`, preenchido
  pelo banco) e contato de emergência; um por pessoa, **só o secretário** lê e
  edita. Não aparece nos registros nem nas exportações dos registros; tem a
  própria Lista de contatos (`secretario/pessoas/contatos`: cópia por pessoa
  ou várias, exportação em PDF, CSV e Word, com ou sem emergência).
- `congregacoes.comissao_aceita_servos` (migração 046): o coordenador permite servo ministerial como
  secretário ou SS. `congregacoes.exigir_2fa` e `codigos_recuperacao_2fa` (migração 045): o coordenador liga o segundo
  fator dos anciãos; os códigos de recuperação (só o hash, uso único) ficam numa tabela fechada,
  lida só pela chave secreta. O fator em si (TOTP) fica no Supabase Auth. Ver [2fa.md](2fa.md).
- `assistencias` — assistência às reuniões (S-88): congregação, mês, reunião
  (`meio_semana`/`fim_semana`), semana 1–5, número **ou** nota (não houve
  reunião). Só o secretário. Semana sem linha = não preenchida.
- `grupos` — grupos de campo, `superintendente_id`.
- `relatorios` — um por pessoa e mês (`mes` = 1º dia). `tipo_servico` do mês
  (publicador, pioneiro_auxiliar, pioneiro_regular, pioneiro_especial,
  missionario_campo), `horas` (de campo), `horas_abono` (LDC, só PR),
  `estudos`, `participou_ministerio`, `observacoes` (do publicador).
- `observacoes_registro` — observação **do secretário** por pessoa e mês.
- `administradores` — logins de administrador da instalação (entram por SQL).
- `solicitacoes_exclusao` — pedidos de exclusão de dados (migração 021): a
  pessoa pede em Configurações (`solicitar_exclusao`; nome, e-mail e
  congregação copiados pelo banco; um pendente por login) e o administrador
  da instalação responde em `/instalacao` (concluído ou recusado, com texto).
- `territorio_atividades` — cada quadra (ou território) dada como feita num registro de trabalho, com casas feitas,
  não encontradas e pendentes naquela hora, dirigente e dia/hora da saída (migração 048). Tabela fechada; a Análise de
  territórios lê por `analise_atividades` e `analise_mapa` (comissão, servo de territórios e SGs). Cobertura manual
  (migração 049): trabalho sem saída (`saida_id` nulo) criado por `registrar_cobertura`.
- `encontros_dirigentes` — dirigente da semana da saída que reúne vários grupos de campo (migração 051); as saídas dos
  grupos são linhas de `saidas_campo` com o mesmo `encontro_id` e `grupo_id`; `territorios.grupo_id` é o grupo do território.
- `tp_equipamentos`, `tp_pontos`, `tp_turnos`, `tp_turno_pessoas` — testemunho público (migração 053): carrinhos, displays e mesas
  (status disponível/em manutenção), pontos no mapa, horários (avulsos, em saída de campo ou fixos) com até duas pessoas. Só se
  escreve pelas funções `tp_*`; ver [testemunho-publico.md](testemunho-publico.md).
- `aprovacoes_sorteio` — log das decisões sobre a prévia do Sorteio das designações (migração 047):
  quem decidiu, semanas, áreas, opções, se conferiu ("Sim, conferi" ou "Não, preciso editar"),
  se editou a prévia e o resultado (aplicado, parcial, não aplicado); sem nomes das designações.
  Só `registrar_aprovacao_sorteio` grava; comissão de serviço, editores e o próprio autor leem.
- `historico_funcoes` — cada designação ou saída de secretário, coordenador,
  SS, SG e das funções de servo (quem, quando, por quem); preenchido por
  triggers. Comissão de serviço lê.
- `servos_designados` — servo de contas, servo de publicações e
  administrador da conta bancária (migração 022): um de cada por congregação,
  ancião ou servo ministerial ativo; fora de `funcoes`. Só `designar_servo`
  grava; cadastro desativado ou que vira publicador sai da função (trigger).
- `eventos_congregacao` — eventos que o secretário cadastra (tipo, título,
  data, hora, observação); todos da congregação leem (migração 036). Migração 043: hora opcional,
  `data_fim` e `hora_fim`, tipos `manutencao_salao` e `recreacao` (no lugar de `mutirao`) e
  `notificacoes_preferencias.eventos_lembretes` (até 3 antecedências, 0–180 dias) no lugar de `eventos_dias_antes`; migração 044: `eventos_horas` (hora de cada lembrete) no lugar de `hora_eventos`.
  `notificacoes_preferencias` ganhou as escolhas de eventos, designações e
  silêncio/pausa; `notificacoes_enviadas` passa a ser legível pela própria pessoa.
- `integracoes_config` — configuração das integrações (hoje só `email`: o SMTP que o administrador informa
  em Integrações), cifrada pelo servidor (AES-256-GCM, chave derivada de `INSTALACAO_SEGREDO`,
  `lib/integracoes/cofre.ts`); fechada: sem policy nem grant, só a chave secreta acessa (migração 058).
- `manutencao_lembretes` — manutenções do Salão do Contato de Manutenção (objeto, serviço,
  vencimento, data do lembrete, origem `congresso`/`personalizado`, fase, conclusão); só o
  contato da congregação lê e mexe (migração 039). `lembretes_funcao` ganhou `mes`
  (pedido anual/arquivo) e `servos_designados` a função `contato_manutencao`.
- `territorio_compartilhamentos` e `territorio_compartilhamento_casas` — parte do
  território compartilhada com um capitão (quadra/parte ou lista de casas) e as
  marcas dele; fechadas, só por funções (migração 038).
- `designacoes_avisadas` — foto das designações de cada pessoa por semana no último
  aviso enviado (base do aviso de mudança); sem policies, só a chave secreta
  (migração 037). `notificacoes_preferencias` ganhou `vespera_ativo`,
  `hora_vespera`, `editor_ativo` e `hora_editor`.
- `lembretes_funcao` — escolhas de cada pessoa para os lembretes das funções
  (contas e inventário de publicações; dia, hora, repetições, insistência; `ativado_em`); o trigger confere
  quem pode ter cada lembrete (`papel_lembrete`).
- `lembretes_ciclos` — por pessoa, lembrete e ciclo (semana, mês ou
  trimestre): último aviso, "Me lembre de novo" e "Já fiz". O envio grava
  (chave secreta); a pessoa responde por `responder_lembrete`.
- Designações (migração 025; ver `docs/designacoes.md`): `editores_designacoes`
  (até 3 por congregação), `semanas_reuniao` (evento da semana; `assembleia_data` = dia da assembleia, 054),
  `partes_reuniao` (partes do meio e do fim de semana e o apoio: indicadores,
  som, microfone), `saidas_campo` + `designacoes_campo`, `grupos_limpeza` +
  `grupos_limpeza_membros` (pessoa em um grupo só) + `limpeza_config` (início
  do rodízio) + `limpeza_semanas` (exceções). Semana = a segunda-feira.
- `familias` + `familias_membros` (migração 027; pessoa em uma família só;
  o secretário grava, a comissão lê) e `situacoes_partes` (limitado, não
  habilitado, repreendido; **confidencial**: só a comissão lê, só o
  secretário define por `definir_situacao_partes`). Sem coluna de
  congregação nelas: tabela com chave para pessoas **e** congregacoes faz a
  API achar duas ligações e quebra a consulta do cadastro (ver 026).
- `territorios` (migração 028, PostGIS no schema `extensions`): número,
  nome, tipo (urbano/rural), observações e `limite` (MultiPolygon, SRID
  4326). Comissão e servo de territórios (`servos_designados`, designado pelo
  SS) leem por `territorios_mapa` (GeoJSON) e gravam só por
  `salvar_territorio` / `excluir_territorio` (`cuida_territorios_da`).
- `territorio_imoveis` (migração 030): casas e construções de cada
  território (contorno Polygon, origem VIDA/OSM/manual, número,
  observações, `nao_visitar`). Mesmo acesso dos territórios; grava-se por
  `salvar_imovel`, `excluir_imoveis` e `importar_imoveis` (lotes de até
  500, até 20 mil casas por território, ignora repetidas e fora do território).
- `territorio_divisoes` (migração 031): quadras (urbano) e partes internas
  (rural) de um território — nome, `ordem` (sequência das designações),
  contorno MultiPolygon recortado pelo limite. `territorio_imoveis.divisao_id`
  é calculado pelo banco (trigger + `reatribuir_casas`). Grava-se por
  `salvar_divisao`, `reordenar_divisoes` e `excluir_divisao`.
  "Não visitar" só muda por SS, servo de territórios e SGs
  (`pode_marcar_nao_visitar`).
- `territorio_imoveis.tipo` (migração 032): `casa`, `moradia_irmao` ou `salao`; `salvar_imovel` recebe `tipo_imovel` (nulo mantém).
- Prédios e condomínios (migração 041): `territorio_imoveis.tipo` ganha `predio`, `condominio` e `unidade`;
  colunas `predio_id` (unidade → prédio, cascade), `condominio_id` (casa/prédio → condomínio, set null, calculado
  pelo ponto interno) e `marcavel` (falso no condomínio e no prédio que tem unidades). Migração 042: `nome` (prédio/condomínio, até 60), `bloco` e `andar` (0 = térreo) das unidades. Unidade copia o contorno
  do prédio e só se cria/edita por `salvar_unidades`; unidade com registro de trabalho não se exclui.
  "Não visitar" no prédio/condomínio propaga para o que há dentro (e desmarcar também desmarca).
- `territorio_designacoes` (migração 033): unidade (território + quadra opcional)
  de cada saída e semana. `territorio_trabalhos` (+ `territorio_trabalho_casas`):
  o que o dirigente trabalhou (território/quadra, concluída, diferente do
  designado, motivo) e o estado de cada casa (feito / não encontrado).
  `territorios.ciclo_inicio` / `ciclo_concluido_em` controlam o ciclo. Leitura
  direta só da comissão e do servo de territórios; o resto, por funções
  (`territorios_da_semana`, `meu_territorio_campo`, `territorio_para_campo`,
  `registrar_trabalho`, `designar_territorio`).
- `dirigentes_campo_opcoes` (migração 034): só a exceção do "Dirigente de campo"
  por pessoa (sem linha = padrão: irmão batizado, menos limitado). Sem acesso
  direto; o secretário grava por `definir_dirigente_campo`. Leitura dos
  territórios por `ve_territorios_da` (comissão, servo de territórios, dirigentes
  de campo e SGs); histórico em `historico_territorio`.
- Login de uma pessoa: convite por e-mail (`inviteUserByEmail`), a pessoa
  define a senha em `/definir-senha`. Não há cadastro aberto.

