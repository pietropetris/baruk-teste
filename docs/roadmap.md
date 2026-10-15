# Roadmap do Baruk

Atualizado em 15/10/2026. Regras e convenções em vigor: [CLAUDE.md](../CLAUDE.md).

## Feito

- Relatório mensal do publicador (mês anterior ou atual), pioneiro auxiliar
  marcado no mês, abono de horas (LDC) do pioneiro regular.
- Visão Congregacional (Geral / Por categoria, subtotais copiáveis), "Meu Grupo"
  do superintendente.
- Congregações e pessoas separadas de usuários; convite por e-mail e definição
  de senha.
- Área do secretário: Pessoas da Congregação, Grupos de Campo, Registros.
- Registros de Publicador: lista com métricas (participações, horas e médias,
  inativo calculado), ficha anual, edição por mês e "Editar todos",
  observações do secretário, metas do pioneiro regular.
- Campos do S-21 no cadastro e exportação dos registros: S-21 em PDF, CSV
  (Excel) e JSON (migração entre instalações) — uma pessoa ou várias,
  período em anos de serviço.
- Telefone, endereço (com data da última alteração) e contato de emergência
  na ficha da pessoa e Lista de contatos (cópia e exportação em PDF, CSV e
  Word), só para o secretário.
- Aba Reuniões: assistência por semana (meio e fim de semana), médias do mês
  e do ano de serviço, resumo anual como no S-88.
- Importação de registros (JSON do Baruk e CSV) com prévia, casamento de
  pessoas e conflitos; gravação numa transação, com rastro em `importacoes`.

## Próximos passos

- [ ] **Relatórios permanentes no banco** — remover a policy `relatorios_delete`
      (o app já não oferece excluir).
- [ ] **Painel de administrador** — o coordenador define secretário, SS e outras
      funções (hoje via SQL; ver `definir_secretario()` na migração 008).
- [ ] **Habilitações na congregação** — discursante (local/externo), leitor,
      presidente, indicador etc.: tabela própria, separada de `funcoes`
      (funções = privilégios no app; habilitações = designações possíveis).
- [ ] **SMTP próprio** no Supabase (Resend, Brevo…) — o serviço padrão só
      entrega para e-mails da equipe do projeto.
- [ ] **Projeto de desenvolvimento separado** no Supabase antes de entrarem
      dados reais (o atual é o de produção).
- [ ] Módulos futuros: partes das reuniões, saídas de campo, territórios,
      discursos em outras congregações; várias congregações usando o app.

## Decisões em aberto

- **Metas de pioneiro especial e missionário em campo** — hoje não há meta nem
  métricas para eles (a de 600 h é só do PR).
- **S-21 editável** — o PDF sai com os campos achatados (fixos). Oferecer uma
  versão editável para uma pessoa e um ano?
- **Exportar S-21 pela comissão e pelos SGs** — hoje só o secretário exporta.
- **Inativo na Visão Congregacional** — deve deixar de contar nos totais ou na
  lista de pendentes?
- **Dados do S-21 fora do alcance do próprio publicador** — no app ele não os
  vê, mas a API permite ler a própria linha de `pessoas`. Mover para tabela
  própria (como `observacoes_registro`) se for preciso.
- **Observações do publicador e SGs** — o app não mostra ao SG, mas o RLS de
  `relatorios` permite a leitura pela API.
- **Link de convite vencido com sessão aberta** — o aviso não aparece para quem
  já está logado (vai direto para o início).
- **Janela de "Participações"** — só meses fechados (o mês em andamento não
  conta). Incluir o mês atual quando já enviado?
- **PR que começa no meio do ano** — requisito de 600 h integral ou proporcional?
- **Contatos para o SG e na exportação** — hoje só o secretário vê telefone,
  endereço e contato de emergência; o SG precisaria deles? Levar no JSON de
  migração? Preencher o endereço pelo CEP (serviço externo, ex.: ViaCEP)?
- **Assistência para a comissão** — hoje só o secretário vê e lança. O
  coordenador ou quem conta a assistência deveria lançar? Exportar o S-88?
- **Desfazer uma importação** — os dados guardam `importacao_id`; falta a
  tela (e decidir o que fazer com meses editados depois).
- **Corrigir mês antigo de quem hoje é PR** — confirmar que o comportamento atual
  (secretário escolhe o tipo livremente) atende.
