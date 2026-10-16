# Decisões do Baruk

Princípios que orientam o projeto. Valem para todo código novo e para as
sugestões de qualquer conversa sobre o Baruk. Regras práticas no dia a dia:
[CLAUDE.md](../CLAUDE.md); o que falta fazer: [roadmap.md](roadmap.md).

Registrado em 16/10/2026. Fase atual: **desenvolvimento e testes** (a
distribuição para outras congregações ainda não começou).

## Propósito

- O Baruk é um app **congregacional, gratuito e sem fins lucrativos**: não gera
  receita para o desenvolvedor nem para a organização das Testemunhas de Jeová.
- É um projeto **independente e não oficial**, sem vínculo com a organização.
  Usar ou não um app desse tipo é decisão de cada congregação.
- Nunca passa dinheiro pelo projeto: nada de cobrança, assinatura ou repasse.

## Código aberto

- O código será **software livre**, num repositório público no GitHub, com
  licença **AGPL-3.0** (quem modificar e oferecer o Baruk pela internet precisa
  disponibilizar o código modificado).
- Contribuições de outros irmãos entram por pull request no repositório principal.
- **Formulários oficiais** (S-21, S-88…) e marcas da organização não são
  redistribuídos no repositório público. Antes de publicar, o modelo do S-21
  (`lib/s21/S-21_T.pdf`) passa a ser fornecido por cada instalação, e o
  repositório público começa com histórico limpo.

## Instalações e custos

- Cada congregação roda **a própria instalação** (banco e app em contas dela)
  e paga direto aos provedores: hospedagem, IA, WhatsApp etc.
- Algumas congregações podem **dividir uma instalação** e ratear os custos
  entre si. O código já suporta várias congregações num banco
  (`congregacao_id` + RLS); quem administra a instalação não lê os dados das
  congregações.
- Os dados ficam **sob controle de cada congregação**, que é a controladora
  perante a LGPD. O projeto não guarda dados de ninguém.

## Plataforma

- **Núcleo**: Postgres com Supabase (Auth, API e RLS), na nuvem ou
  auto-hospedado, e um servidor Node ou Docker para o Next.js. A Vercel é só
  uma das hospedagens possíveis.
- Instalações em hospedagens diferentes continuam compatíveis entre si, desde
  que rodem uma versão compatível do Baruk.
- **Módulos opcionais** (IA, WhatsApp, notificações, login por código,
  modo sem internet) só funcionam quando a instalação configura as próprias
  credenciais; sem elas, ficam desligados e escondidos.

## Troca de dados entre congregações (federação, futuro)

- As instalações conversam por uma **API HTTP com formatos versionados**, sem
  depender do provedor de cada uma, como o e-mail.
- Cada instalação terá um **par de chaves** e assinará o que envia. A
  congregação é identificada pelo **número oficial** e pelo endereço da
  instalação.
- Toda troca exige **aceite humano** de quem recebe (secretário) e leva só os
  dados necessários. O que foi enviado fica registrado.
- Sem servidor central obrigatório: o endereço de cada instalação é
  informado diretamente, ou por uma lista pública opcional no repositório.
- Primeiro caso: **transferência de publicador** (o JSON `baruk-registros` já
  é a base). Depois: discursos e convites entre congregações.

## Privacidade

- Dados de pessoas de uma congregação são **dados sensíveis** (revelam
  convicção religiosa): só o necessário, só para quem precisa (RLS).
- Para IA e federação, enviar o **mínimo** (de preferência sem nomes) e deixar
  claro ao usuário o que sai da instalação.
- O repositório nunca recebe dados reais, credenciais nem chaves.
- **IA com vários provedores**: cada instalação escolhe o provedor de IA
  (Claude, OpenAI, Gemini ou serviço compatível, inclusive modelos abertos
  rodando num computador próprio) e paga o próprio uso. Sem IA o app continua
  completo. Todo modelo novo passa pelo teste com folhas reais antes de ser
  recomendado. Planos gratuitos costumam usar os dados enviados para treinar
  modelos: a congregação decide sabendo disso.
- **Leitura da folha de assistência por IA** (primeiro módulo de IA): a foto da
  folha S-3-T vai para o provedor de IA da instalação, com a chave da congregação. A folha
  só tem totais de assistência (sem nomes); a foto não é guardada no Baruk, e
  os números só são gravados depois da conferência de quem lançou.
