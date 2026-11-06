# Registros: S-21, exportação e importação

Detalhes do módulo; regras gerais no [CLAUDE.md](../CLAUDE.md).

## S-21 (Registro de Publicador de Congregação)

- Modelo oficial em `lib/s21/S-21_T.pdf` (não alterar); uma página = um ano.
- O PDF tem `/AcroForm /Fields` vazio: o gerador registra os campos de texto
  na memória e **desenha** as marcas das caixas (a aparência original fica
  deslocada ao achatar). Mapeamento dos campos documentado em `lib/s21/gerar.ts`.
- Horas = só de campo; abono vai nas observações como "28h LDC" (só no PDF),
  junto da observação do secretário.


## Exportação e importação (CSV e JSON)

- **CSV** (planilha): uma linha por pessoa e mês com relatório ou observação do
  secretário. Feito para o Excel em português: UTF-8 com BOM, `;`, CRLF; ano e
  mês em colunas numéricas. Textos iniciados por `= + - @` ganham `'` na frente
  (contra injeção de fórmula); o importador o remove.
- **JSON** (`formato: "baruk-registros"`, `versao`): migração entre instalações
  do Baruk. Leva cadastro (dados do S-21), relatórios e observações do
  secretário; não leva login, funções nem ids de grupo (só o nome).
  Mudança incompatível → incrementar `VERSAO` em `lib/exportacao/json.ts`.
- **Importação** (`/secretario/registros/importar`, só o secretário): o
  navegador lê o arquivo (`lib/importacao`), mostra a prévia e chama a RPC
  `importar_registros` (migração 014) — transação única, com RLS; sem passar
  por Server Action (limite de 1 MB). Regras:
  - pessoa do arquivo → mesma pessoa pelo id (mesma instalação), por nome +
    nascimento ou só pelo nome (marcado "confira"); ou cadastro novo;
  - mês já registrado é **mantido**, salvo se o secretário marcar "Substituir";
    nada é excluído;
  - publicador com horas (antes de nov/2023) vira "Participou", sem horas;
    LDC fora de PR é ignorado (avisos na prévia);
  - na pessoa existente, o JSON só completa sexo e datas em branco;
  - tudo que é gravado leva `importacao_id` (tabela `importacoes`).

