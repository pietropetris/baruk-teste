import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ClipboardPen } from "lucide-react";
import { exigirSecretario } from "@/lib/permissoes";
import { nomeDoGrupo } from "@/lib/grupos";
import { anoDeServico, formatarData, formatarDataHora, tempoDecorrido, ultimoMesFechado } from "@/lib/mes";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Contato, Grupo } from "@/lib/types";
import { PessoaForm, type PessoaEditavel } from "../pessoa-form";
import { AcessoApp, type EstadoAcesso } from "../acesso-app";
import { ContatoForm } from "../contato-form";

export const metadata: Metadata = { title: "Editar cadastro" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EditarPessoaPage({ params }: PageProps<"/secretario/pessoas/[id]">) {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link
        href="/secretario/pessoas"
        className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900"
      >
        <ChevronLeft className="size-4" />
        Pessoas da Congregação
      </Link>
      <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
        {params.then(({ id }) => (
          <Edicao id={id} />
        ))}
      </Suspense>
    </div>
  );
}

type PessoaEdicao = PessoaEditavel & { usuario_id: string | null };

async function Edicao({ id }: { id: string }) {
  if (!UUID.test(id)) notFound();
  const { supabase, pessoa: secretario } = await exigirSecretario();

  const [pessoaRes, gruposRes, contatoRes, membrosRes] = await Promise.all([
    supabase
      .from("pessoas")
      .select(
        "id, nome, designacao, grupo_id, pioneiro_regular, pioneiro_especial, missionario_campo, funcoes, ativo, usuario_id, sexo, esperanca, data_nascimento, data_batismo",
      )
      .eq("id", id)
      .eq("congregacao_id", secretario.congregacao_id)
      .maybeSingle<PessoaEdicao>(),
    supabase
      .from("grupos")
      .select("id, nome")
      .eq("congregacao_id", secretario.congregacao_id)
      .order("nome")
      .overrideTypes<Pick<Grupo, "id" | "nome">[], { merge: false }>(),
    supabase
      .from("contatos")
      .select(
        "telefone, cep, logradouro, numero, complemento, bairro, cidade, uf, endereco_atualizado_em, emergencia_nome, emergencia_telefone, emergencia_parentesco, emergencia_testemunha",
      )
      .eq("pessoa_id", id)
      .maybeSingle<Contato>(),
    // Para escolher o contato de emergência entre as pessoas da congregação.
    supabase
      .from("pessoas")
      .select("id, nome, contatos(telefone)")
      .eq("congregacao_id", secretario.congregacao_id)
      .eq("ativo", true)
      .neq("id", id)
      .order("nome")
      .overrideTypes<
        { id: string; nome: string; contatos: { telefone: string | null } | null }[],
        { merge: false }
      >(),
  ]);

  if (pessoaRes.error) throw new Error(`Erro ao carregar cadastro: ${pessoaRes.error.message}`);
  const pessoa = pessoaRes.data;
  if (!pessoa) notFound();

  if (contatoRes.error) console.error("Erro ao carregar contatos:", contatoRes.error);
  const contato = contatoRes.data;
  const alteracao = contato?.endereco_atualizado_em;

  if (membrosRes.error) console.error("Erro ao carregar pessoas:", membrosRes.error);
  const membros = (membrosRes.data ?? []).map((m) => ({
    id: m.id,
    nome: m.nome,
    telefone: m.contatos?.telefone ?? null,
  }));

  const grupos = gruposRes.data ?? [];
  const estado = await estadoDoAcesso(pessoa.usuario_id);
  const bloqueioRemocao =
    pessoa.id === secretario.id
      ? "Este é o seu acesso."
      : pessoa.funcoes.length > 0
        ? "Acesso de quem tem funções administrativas só pode ser removido pelo administrador."
        : undefined;

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{pessoa.nome}</h1>

      <section className="card p-5 sm:p-6">
        <PessoaForm
          pessoa={pessoa}
          grupos={grupos.map((g) => ({
            id: g.id,
            nome: nomeDoGrupo(g.nome, grupos.length, secretario.congregacao?.nome),
          }))}
        />
      </section>

      <section className="card p-5 sm:p-6">
        <ContatoForm
          pessoaId={pessoa.id}
          contato={contato}
          membros={membros}
          ultimaAlteracao={alteracao ? `${formatarData(alteracao)} – ${tempoDecorrido(alteracao)}` : null}
        />
      </section>

      <section className="card divide-y divide-slate-100 text-sm">
        <AcessoApp
          pessoaId={pessoa.id}
          nome={pessoa.nome}
          estado={estado}
          bloqueioRemocao={bloqueioRemocao}
        />
        <Link
          href={`/secretario/registros/${pessoa.id}?ano=${anoDeServico(ultimoMesFechado())}&mes=${ultimoMesFechado()}`}
          className="flex items-center gap-3 p-5 transition hover:bg-slate-50 sm:px-6"
        >
          <ClipboardPen className="size-5 shrink-0 text-primaria-600" />
          <div>
            <p className="font-medium text-slate-900">Registro de publicador</p>
            <p className="text-slate-500">Ver, lançar ou corrigir relatórios e observações.</p>
          </div>
        </Link>
      </section>
    </>
  );
}

/**
 * Situação do login da pessoa. Lido pela API de administração (o e-mail e o
 * último acesso ficam em auth.users) — chamado só depois de exigirSecretario().
 */
async function estadoDoAcesso(usuarioId: string | null): Promise<EstadoAcesso> {
  if (!usuarioId) return { tipo: "sem-acesso" };

  const { data, error } = await createAdminClient().auth.admin.getUserById(usuarioId);
  if (error || !data.user) {
    console.error("Erro ao consultar login:", error?.status, error?.message);
    return { tipo: "ativo", email: "(e-mail indisponível)", ultimoAcesso: null };
  }

  const u = data.user;
  if (!u.last_sign_in_at) {
    return {
      tipo: "convite-pendente",
      email: u.email ?? "",
      convidadoEm: u.invited_at ? formatarDataHora(u.invited_at) : null,
    };
  }
  return { tipo: "ativo", email: u.email ?? "", ultimoAcesso: formatarDataHora(u.last_sign_in_at) };
}
