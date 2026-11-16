# Segundo fator (2FA) (migrações 045 e 046)

Detalhes do módulo; regras gerais no [CLAUDE.md](../CLAUDE.md).

## Como funciona

- **Opcional para qualquer pessoa**: em Configurações → Verificação em duas
  etapas qualquer login cadastra o segundo fator (046); a partir daí o app pede o
  código a cada login (`exige_segundo_fator()` conta quem tem fator verificado).
- **Obrigatório** para todo cadastro de **ancião** e para quem está na comissão de
  serviço (inclusive servo ministerial autorizado), quando o coordenador liga
  "Exigir o segundo fator" (Administração → Funções; `congregacoes.exigir_2fa`,
  nasce **desligado**; só liga se todos eles já cadastraram).
- **Fatores** (Supabase Auth MFA): **passkey** (biometria, PIN ou senha do aparelho,
  fator WebAuthn do Supabase; a opção sugerida) e **app autenticador** (TOTP,
  RFC 6238: Google Authenticator, Microsoft Authenticator, Authy, 1Password,
  Bitwarden, Proton Authenticator… com QR code, chave e link `otpauth://`). Pode
  ter os dois. Cadastro e confirmação em `/2fa`; a passkey usa o cliente do
  navegador (`app/2fa/passkey.tsx`).
- **Fora do `(app)`**: `/2fa` (`app/2fa/`) abre mesmo com o resto bloqueado; tem
  "Sair". Não é rota pública (exige login).
- **Aplicação em três camadas** (a flag desligada não bloqueia nada):
  1. **Banco**: `segundo_fator_ok()` (claim `aal2` do JWT) é exigido por
     `secretario_da`, `ve_registros_da`, `supervisiona` e `coordenador_da`
     (`superintendente_servico_da`, `editor_designacoes_da`; `cuida_territorios_da` herda de `ve_registros_da`). Ancião sem o código
     vira, para o banco, um publicador comum. A linha da própria pessoa e
     `minha_congregacao_id` não mudam.
  2. **Servidor**: `getPessoa()` manda o ancião sem `aal2` para `/2fa`;
     `funcaoDaAcao()` (Server Actions, inclusive as que usam a chave secreta
     depois de conferir a função) o trata como sem funções.
  3. **Tela**: `/2fa` pede o código (ou cadastra o app).
- **Recuperação** (o Supabase não tem códigos de recuperação estáveis):
  - 10 **códigos de recuperação** de uso único (`codigos_recuperacao_2fa`, só o
    hash SHA-256; tabela sem policies, só a chave secreta). Aparecem **uma vez**,
    ao cadastrar; Configurações → Verificação em duas etapas gera outros.
  - Usar um código (em `/2fa`, "Perdi o celular ou o app") remove o app antigo e
    leva ao cadastro de outro.
  - O **coordenador** redefine o de outro ancião (Administração); o
    **administrador da instalação** redefine o do coordenador e pode **desligar a
    exigência** da congregação (`/instalacao`) — saída de emergência.

## Como ligar numa congregação (ordem)

1. `npx supabase db push` (045) e deploy do código.
2. No Supabase, conferir que o **MFA TOTP** está ativo (Authentication → Sign In
   / Providers → Multi-Factor; no Supabase hospedado costuma vir ligado;
   auto-hospedado: `GOTRUE_MFA_TOTP_ENROLL_ENABLED` e `GOTRUE_MFA_TOTP_VERIFY_ENABLED`).
3. Cada ancião cadastra o app (Configurações → Verificação em duas etapas) e guarda
   os códigos de recuperação.
4. O coordenador (já com o código confirmado nesta sessão) liga a exigência.

## Decisões e limites

- **Passkey**: o fator WebAuthn do `auth-js` é **experimental** e precisa estar ligado no
  servidor de autenticação (Supabase: MFA WebAuthn; auto-hospedado: variáveis
  `GOTRUE_MFA_WEB_AUTHN_*` com o domínio da instalação). Se não estiver, o app mostra um
  aviso e o app autenticador segue funcionando. A passkey fica presa ao domínio: trocar
  o endereço do app exige cadastrar de novo. Os códigos de recuperação são nossos
  (não os nativos, também experimentais).
- Sessões antigas de ancião seguem em `aal1` até confirmar o código; a flag vale
  na hora para todos. Só dá para ligar a exigência quando **todos** os anciãos com acesso já
  cadastraram o app.
- Ao redefinir o 2FA de alguém, uma sessão que já estava em `aal2` continua assim até o token
  expirar (a API de administração não encerra sessões por usuário).
- O desligamento pelo administrador da instalação não deixa registro (a fazer: log de auditoria).
- Saída de emergência: quem tem um fator cadastrado continua sendo desafiado mesmo com a exigência
  desligada; se o coordenador perdeu o celular e os códigos, o administrador da instalação usa **Redefinir
  o 2FA do coordenador** (e, se for o caso, "Desligar a exigência").
- Não é 2FA para o administrador da instalação (ele não lê dados das congregações).
- O SG que é servo ministerial lê dados de registro do próprio grupo; isso não
  depende de 2FA e fica como decisão separada (ver [roadmap.md](roadmap.md)).

## Servos ministeriais na comissão de serviço (migração 046)

Quando faltam anciãos, o coordenador liga "Permitir servos ministeriais na comissão de
serviço" (Administração → Funções; `congregacoes.comissao_aceita_servos`). Aí o secretário
e o superintendente de serviço podem ser servos ministeriais (o coordenador continua
ancião); `trocar_funcao` confere a autorização e a regra `pessoas_funcoes_anciao_check`
aceita servo só com essas duas funções. Só desliga quando não há servo na comissão. O 2FA
exigido vale para eles como para os anciãos.
