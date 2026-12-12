// Provedores de e-mail oferecidos no painel de Integrações. Todos funcionam por
// SMTP: o cartão só preenche servidor e porta e explica o passo a passo.
// Valores conferidos na documentação de cada serviço; mudam de vez em quando.

export type ProvedorEmail = {
  id: "gmail" | "brevo" | "resend" | "outro";
  nome: string;
  resumo: string;
  servidor: string;
  porta: number;
  /** Usuário fixo do provedor (Resend usa "resend"); vazio = a pessoa informa. */
  usuario?: string;
  rotuloUsuario: string;
  rotuloSenha: string;
  passos: string[];
  aviso?: string;
  link?: { texto: string; url: string };
};

export const PROVEDORES_EMAIL: ProvedorEmail[] = [
  {
    id: "gmail",
    nome: "Gmail",
    resumo: "O mais simples: serve qualquer conta Google, sem domínio próprio.",
    servidor: "smtp.gmail.com",
    porta: 465,
    rotuloUsuario: "Seu e-mail do Gmail",
    rotuloSenha: "Senha de app (16 letras)",
    passos: [
      "Entre na sua conta Google e ative a verificação em duas etapas.",
      "Abra a página de senhas de app, crie uma com o nome “Baruk” e copie as 16 letras.",
      "Informe aqui o seu Gmail e essa senha de app (não a senha da conta).",
    ],
    aviso: "Limite de cerca de 500 e-mails por dia, mais que suficiente para uma congregação.",
    link: { texto: "Criar senha de app no Google", url: "https://myaccount.google.com/apppasswords" },
  },
  {
    id: "brevo",
    nome: "Brevo",
    resumo: "Plano gratuito (cerca de 300 e-mails por dia); aceita remetente verificado, sem domínio.",
    servidor: "smtp-relay.brevo.com",
    porta: 587,
    rotuloUsuario: "Login SMTP (aparece no painel do Brevo)",
    rotuloSenha: "Chave SMTP",
    passos: [
      "Crie uma conta gratuita no Brevo e confirme o seu e-mail de remetente.",
      "Em SMTP e API, copie o login SMTP e gere uma chave SMTP.",
      "Informe aqui o login, a chave e o remetente já verificado.",
    ],
    aviso: "A conta nova pode precisar de ativação do envio por SMTP: o próprio Brevo avisa se for o caso.",
    link: { texto: "Abrir o Brevo", url: "https://app.brevo.com/settings/keys/smtp" },
  },
  {
    id: "resend",
    nome: "Resend",
    resumo: "Plano gratuito; para enviar a qualquer pessoa exige um domínio seu verificado.",
    servidor: "smtp.resend.com",
    porta: 465,
    usuario: "resend",
    rotuloUsuario: "Usuário",
    rotuloSenha: "Chave de API do Resend",
    passos: [
      "Crie uma conta no Resend e verifique o seu domínio (Domains).",
      "Gere uma chave de API (API Keys) e copie.",
      "Informe aqui a chave e um remetente do seu domínio.",
    ],
    aviso: "Sem domínio verificado, o Resend só entrega para o e-mail do dono da conta.",
    link: { texto: "Abrir o Resend", url: "https://resend.com/api-keys" },
  },
  {
    id: "outro",
    nome: "Outro servidor",
    resumo: "cPanel, provedor da congregação ou qualquer SMTP.",
    servidor: "",
    porta: 465,
    rotuloUsuario: "Usuário",
    rotuloSenha: "Senha",
    passos: [
      "Peça ao provedor o endereço do servidor SMTP, a porta (465 com SSL ou 587), o usuário e a senha.",
      "Informe tudo aqui, junto com o remetente.",
    ],
  },
];
