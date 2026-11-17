# Baruk

App de gestão de congregações (Testemunhas de Jeová): relatórios mensais de
serviço de campo, designações, territórios e mais. **Gratuito, sem fins
lucrativos, independente e não oficial.** Cada congregação roda a própria
instalação, com os dados sob o controle dela. Princípios do projeto:
[docs/decisoes.md](docs/decisoes.md).

## Instalar

Você precisa de uma conta no **GitHub** (as outras são criadas a partir dela).

[![Instalar com a Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FSEU-USUARIO%2Fbaruk&project-name=baruk&repository-name=baruk&env=INSTALACAO_SEGREDO&envDescription=Uma%20senha%20longa%20qualquer%2C%20s%C3%B3%20sua%3A%20libera%20a%20p%C3%A1gina%20%2Finstalar%20para%20criar%20o%20administrador.&envLink=https%3A%2F%2Fgithub.com%2FSEU-USUARIO%2Fbaruk%2Fblob%2Fmain%2Fdocs%2Finstalacao.md&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22supabase%22%2C%22productSlug%22%3A%22supabase%22%2C%22protocol%22%3A%22storage%22%7D%5D)

Passo a passo, custos, limites dos planos gratuitos e como atualizar:
[docs/instalacao.md](docs/instalacao.md).

## Desenvolver

Next.js 16, React 19, Supabase. Leia [CLAUDE.md](CLAUDE.md) (convenções e
estrutura) e [docs/roadmap.md](docs/roadmap.md).

```bash
cp .env.example .env.local   # preencha com os dados do seu projeto Supabase
npm install
npm run migrar               # aplica supabase/migrations (precisa de BARUK_DATABASE_URL)
npm run dev
```
