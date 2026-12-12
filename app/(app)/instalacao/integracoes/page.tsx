import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Bell, ChevronLeft, Mail, MessageCircle, Plug, Sparkles, type LucideIcon } from "lucide-react";
import { configIA } from "@/lib/ia/config";
import { cofreDisponivel } from "@/lib/integracoes/cofre";
import { emailGuardadoExiste, lerEmailGuardado } from "@/lib/integracoes/email-guardado";
import { configEmailAmbiente, configPush } from "@/lib/notificacoes/config";
import { exigirAdminInstalacao } from "@/lib/permissoes";
import { EmailForm } from "./email-form";

export const metadata: Metadata = { title: "Integrações" };

// Painel de Integrações (esqueleto): onde o administrador da instalação verá e,
// numa etapa futura, conectará as APIs de IA, WhatsApp e e-mail para disparos.
// Hoje as credenciais vêm só de variáveis de ambiente (.env.example), nunca do
// código; esta tela mostra o que está ligado, sem expor nenhum segredo.
// Guardar credenciais pelo painel exige um cofre/criptografia no servidor:
// ver docs/roadmap.md ("Painel de Integrações").
export default function IntegracoesPage() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Integracoes />
    </Suspense>
  );
}

type Estado = "ligada" | "desligada" | "em_breve";

type Integracao = {
  id: string;
  titulo: string;
  icone: LucideIcon;
  estado: Estado;
  /** Resumo do que está configurado (sem segredos). */
  detalhe: string;
  descricao: string;
  /** Variáveis de ambiente que ligam a integração. */
  variaveis: string[];
};

async function Integracoes() {
  await exigirAdminInstalacao();

  const ia = configIA();
  const guardado = await lerEmailGuardado();
  const guardadoIlegivel = !guardado && cofreDisponivel() && (await emailGuardadoExiste());
  const email = guardado ?? configEmailAmbiente();
  const origemEmail = guardado ? "painel" : email ? "ambiente" : "nenhum";
  const push = configPush();

  const integracoes: Integracao[] = [
    {
      id: "ia",
      titulo: "Inteligência artificial",
      icone: Sparkles,
      estado: ia ? "ligada" : "desligada",
      detalhe: ia
        ? `Provedor: ${ia.provedor} · modelo principal: ${ia.modeloPrincipal}${ia.modeloReserva ? ` · reserva: ${ia.modeloReserva}` : ""}`
        : "Nenhum provedor configurado; os recursos de IA ficam escondidos.",
      descricao:
        "Leitura da folha de assistência, relatório por voz e assistente de voz. Claude, OpenAI, Gemini ou compatível.",
      variaveis: [
        "IA_PROVEDOR",
        "ANTHROPIC_API_KEY",
        "OPENAI_API_KEY",
        "GOOGLE_GENERATIVE_AI_API_KEY",
        "IA_COMPATIVEL_URL",
        "IA_COMPATIVEL_CHAVE",
        "IA_MODELO_PRINCIPAL",
        "IA_MODELO_RESERVA",
      ],
    },
    {
      id: "email",
      titulo: "E-mail (SMTP)",
      icone: Mail,
      estado: email ? "ligada" : "desligada",
      detalhe: email
        ? `Servidor: ${email.servidor}:${email.porta} · remetente: ${email.remetente} · ${origemEmail === "painel" ? "informado pelo painel" : "vem das variáveis de ambiente"}`
        : "Sem SMTP; ninguém recebe lembretes por e-mail.",
      descricao: "Disparo dos lembretes por e-mail (relatório, funções, eventos, designações e manutenção).",
      variaveis: ["SMTP_SERVIDOR", "SMTP_PORTA", "SMTP_USUARIO", "SMTP_SENHA", "SMTP_REMETENTE"],
    },
    {
      id: "push",
      titulo: "Notificações no aparelho (Web Push)",
      icone: Bell,
      estado: push ? "ligada" : "desligada",
      detalhe: push ? "Chaves VAPID configuradas." : "Sem chaves VAPID; ninguém recebe avisos no aparelho.",
      descricao: "Avisos no celular e no computador, mesmo com o Baruk fechado.",
      variaveis: ["NEXT_PUBLIC_VAPID_CHAVE_PUBLICA", "VAPID_CHAVE_PRIVADA", "VAPID_CONTATO", "NOTIFICACOES_SEGREDO"],
    },
    {
      id: "whatsapp",
      titulo: "WhatsApp",
      icone: MessageCircle,
      estado: "em_breve",
      detalhe: "Ainda não disponível.",
      descricao: "Disparo de lembretes e relatório por mensagem ou áudio, pela API oficial (WhatsApp Cloud API).",
      variaveis: [],
    },
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <Link
          href="/instalacao"
          className="mb-2 inline-flex items-center gap-1 text-sm text-primaria-700 hover:underline"
        >
          <ChevronLeft className="size-4" /> Instalação
        </Link>
        <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
          <Plug className="size-6 text-primaria-700" /> Integrações
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Serviços externos desta instalação. Cada um é opcional: sem credencial, o recurso fica desligado e escondido,
          e o resto do Baruk funciona normalmente.
        </p>
      </div>

      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
        O e-mail já pode ser configurado por aqui. As demais integrações ainda usam as variáveis de ambiente da
        hospedagem (veja o arquivo <code>.env.example</code>); esta tela mostra o que está ligado.
      </p>

      {integracoes.map((i) => (
        <section key={i.id} className="card space-y-3 p-5 sm:p-6" aria-labelledby={`integracao-${i.id}`}>
          <div className="flex items-start gap-3">
            <i.icone className="mt-0.5 size-5 shrink-0 text-primaria-700" />
            <div className="min-w-0 flex-1">
              <h2 id={`integracao-${i.id}`} className="flex flex-wrap items-center gap-2 font-semibold">
                {i.titulo}
                <Selo estado={i.estado} />
              </h2>
              <p className="mt-1 text-sm text-slate-500">{i.descricao}</p>
            </div>
          </div>
          <p className="text-sm text-slate-700">{i.detalhe}</p>
          {i.variaveis.length > 0 && (
            <p className="text-xs text-slate-500">
              Variáveis: <span className="font-mono">{i.variaveis.join(", ")}</span>
            </p>
          )}
          {i.id === "email" ? (
            <EmailForm origem={origemEmail} podeGuardar={cofreDisponivel()} guardadoIlegivel={guardadoIlegivel} />
          ) : (
            <button type="button" disabled className="btn-secondary" title="Em breve">
              {i.estado === "ligada" ? "Alterar credenciais" : "Conectar"} (em breve)
            </button>
          )}
        </section>
      ))}
    </div>
  );
}

function Selo({ estado }: { estado: Estado }) {
  const [texto, classe] =
    estado === "ligada"
      ? ["Ligada", "bg-emerald-100 text-emerald-800"]
      : estado === "desligada"
        ? ["Desligada", "bg-slate-100 text-slate-600"]
        : ["Em breve", "bg-amber-100 text-amber-800"];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-normal ${classe}`}>{texto}</span>;
}
