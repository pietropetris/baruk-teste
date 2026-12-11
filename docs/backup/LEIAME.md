# Backup do Baruk

Cópia diária do banco (estrutura, dados e logins), compactada com senha e
guardada numa pasta do Google Drive por 30 dias. Roda no GitHub Actions, num
**repositório privado só de backup** — nunca no repositório do Baruk, que será
público. O modelo da rotina é [backup.yml](backup.yml).

O backup tem dados sensíveis (nomes, endereços, relatórios, logins): só a
congregação (ou quem ela autorizar) deve ter acesso ao repositório, ao Drive e
à senha.

## Jeito rápido (script)

`scripts/criar-backup.mjs` faz os passos 1, 3 e 4 abaixo sozinho, com a CLI do
GitHub (`gh`, já logada com `gh auth login`): cria o repositório **privado**
(e confere que ficou privado), grava a rotina, grava os segredos
(`SUPABASE_DB_URL`, uma `BACKUP_SENHA` gerada na hora e mostrada uma única vez,
e `RCLONE_CONF` se houver Drive) e dispara o primeiro backup.

```bash
npm run backup:criar                              # backup como artefato do GitHub, 30 dias
npm run backup:criar -- --drive caminho/rclone.conf   # com Google Drive
```

Sem `--drive`, usa `backup-artefatos.yml` (sem Google Drive; a cópia fica no
próprio GitHub). O Google Drive continua manual, no passo 2: a autorização é feita
no navegador pelo `rclone config`. Rodar de novo atualiza a rotina; `--nova-senha`
gera outra senha.

## Configurar (uma vez, à mão)

1. **Repositório privado.** No GitHub, crie um repositório novo, por exemplo
   `baruk-backup`, marcado como **Private**. Nele, use *Add file → Create new
   file*, com o nome `.github/workflows/backup.yml`, e cole o conteúdo de
   [backup.yml](backup.yml).
2. **Acesso ao Google Drive (rclone).** No PC:
   1. Instale o rclone: `winget install Rclone.Rclone` (feche e abra o
      terminal depois).
   2. Rode `rclone config` e responda:
      - `n` (novo remoto) e o nome **`gdrive`**;
      - tipo de armazenamento: **`drive`** (Google Drive);
      - `client_id` e `client_secret`: deixe em branco (Enter); se ele avisar
        que o `client_id` é compartilhado e perguntar se quer continuar,
        responda `y` (um `client_id` próprio no Google Cloud, em modo de
        teste, vence a cada 7 dias e pararia o backup);
      - escopo: **`drive.file`** (o rclone só enxerga os arquivos que ele mesmo
        criou — o resto do seu Drive fica fora do alcance);
      - `service_account_file`: em branco; configuração avançada: `n`;
      - autorizar pelo navegador: `y` — entre na conta Google onde os backups
        devem ficar e autorize;
      - Shared Drive: `n`; confirme e saia com `q`.
   3. Rode `rclone config show gdrive` e copie o trecho que ele mostra, do
      `[gdrive]` até o fim da linha do `token`. (O arquivo fica em
      `%APPDATA%\rclone\rclone.conf`; `rclone config file` mostra o caminho.)
      O token dá acesso ao Drive: cole-o só no segredo do GitHub.
3. **Segredos.** No repositório de backup: *Settings → Secrets and variables →
   Actions → New repository secret*. Crie os três:
   1. `SUPABASE_DB_URL` — no painel do Supabase, no projeto que vai ser
      copiado: *Connect → Session pooler*; copie o endereço e troque
      `[YOUR-PASSWORD]` pela senha do banco.
   2. `BACKUP_SENHA` — uma senha forte para os arquivos `.7z`. Guarde-a num
      gerenciador de senhas ou em papel, **fora do PC**: sem ela, o backup não
      abre.
   3. `RCLONE_CONF` — o trecho do `[gdrive]` copiado no passo 2.
4. **Primeiro backup.** Na aba *Actions* do repositório, abra
   *Backup do Baruk* → *Run workflow*. Em alguns minutos deve aparecer um
   arquivo `baruk-AAAA-MM-DD_HHMM.7z` na pasta **Baruk/backups** do Google
   Drive. Depois disso, ele roda sozinho todo dia às 03:00 (Brasília).

## Pasta do Drive

A pasta é a linha `PASTA_DRIVE` do `backup.yml` (padrão `gdrive:Baruk/backups`;
cada `/` é uma subpasta). Com o escopo `drive.file`, o rclone só enxerga o que
ele mesmo criou:

- escolha um caminho **novo** e deixe o rclone criar as pastas — uma pasta
  criada à mão com o mesmo nome não é usada (ele cria outra ao lado);
- não mova a pasta para dentro de uma pasta sua depois;
- ao trocar o caminho, as cópias antigas ficam na pasta anterior (a limpeza de
  30 dias só atua na nova).

## Quando trocar de banco

Ao ativar o banco real, troque o segredo `SUPABASE_DB_URL` pelo endereço do
banco real. Nada mais muda.

## Restaurar

1. Baixe o `.7z` do Drive e abra-o com o 7-Zip, usando a `BACKUP_SENHA`. Saem
   `papeis.sql`, `estrutura.sql` e `dados.sql`.
2. Restaure num **projeto vazio** do Supabase (para teste, use um projeto
   descartável — nunca o banco em uso). Com o cliente do PostgreSQL (`psql`)
   instalado, e o endereço do Session pooler do projeto de destino:

   ```bash
   psql --single-transaction --variable ON_ERROR_STOP=1 --file papeis.sql --file estrutura.sql --command "SET session_replication_role = replica" --file dados.sql --dbname '<endereço do Session pooler>'
   ```

3. Marque a base como aplicada no projeto restaurado, para a CLI não tentar
   recriá-la: `npx supabase migration repair --status applied 000 --db-url '<endereço>'`
   (e as migrações seguintes que o banco de origem já tinha).

Teste a restauração de vez em quando: backup que nunca foi restaurado não é
garantia.
