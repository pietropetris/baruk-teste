import type { SupabaseClient } from "@supabase/supabase-js";
import { History, Info, UserRound } from "lucide-react";
import { ehCoordenador, ehSecretario, ehSuperintendenteServico } from "@/lib/permissoes";
import type { PessoaLogada } from "@/lib/pessoa";
import { nomeDoGrupo } from "@/lib/grupos";
import { formatarData } from "@/lib/mes";
import {
  ROTULO_DESIGNACAO,
  ROTULO_FUNCAO,
  ROTULO_FUNCAO_SERVO,
  type Funcao as FuncaoApp,
  type FuncaoServo,
  type Grupo,
  type Pessoa,
} from "@/lib/types";
import { designarFuncao, designarServo, designarSuperintendenteGrupo } from "./actions";
import { Designacao, type OpcaoPessoa } from "./designacao";
import { ComissaoServos } from "./comissao-servos";
import { EditoresDesignacoes } from "./editores-designacoes";
import { SegurancaDoisFatores } from "./seguranca";

// Administração da congregação: na aba Funções da Visão Congregacional (secretário)
// e em /administracao (coordenador ou SS que não é secretário). O coordenador
// designa secretário e SS; ele e o secretário designam os SGs. Servo de
// contas, servo de publicações e administrador da conta bancária (migração
// 022): cada um designado por quem o supervisiona (SERVOS, abaixo).

type PessoaFuncao = Pick<Pessoa, "id" | "nome" | "designacao" | "funcoes" | "ativo">;

type Historico = {
  id: number;
  pessoa_nome: string;
  funcao: FuncaoApp | FuncaoServo | "superintendente_grupo" | "editor_designacoes";
  grupo_nome: string | null;
  acao: "designado" | "removido";
  feito_por_nome: string | null;
  feito_em: string;
};

const NOME_FUNCAO: Record<Historico["funcao"], string> = {
  secretario: "secretário",
  coordenador: "coordenador",
  superintendente_servico: "superintendente de serviço",
  superintendente_grupo: "superintendente de grupo",
  servo_contas: "servo de contas",
  servo_publicacoes: "servo de publicações",
  admin_conta_bancaria: "administrador da conta bancária",
  editor_designacoes: "editor de designações",
  servo_territorios: "servo de territórios",
  contato_manutencao: "contato de manutenção",
};

/** Ordem na tela e quem designa cada função de servo (espelha designar_servo). */
const SERVOS: { funcao: FuncaoServo; designadoPor: FuncaoApp; texto: string }[] = [
  { funcao: "servo_contas", designadoPor: "secretario", texto: "Designado pelo secretário." },
  { funcao: "servo_publicacoes", designadoPor: "superintendente_servico", texto: "Designado pelo superintendente de serviço." },
  { funcao: "admin_conta_bancaria", designadoPor: "coordenador", texto: "Designado pelo coordenador." },
  { funcao: "servo_territorios", designadoPor: "superintendente_servico", texto: "Designado pelo superintendente de serviço." },
  { funcao: "contato_manutencao", designadoPor: "coordenador", texto: "Designado pelo coordenador." },
];

type Servo = { funcao: FuncaoServo; pessoa_id: string };

export async function SecaoAdministracao({
  supabase,
  pessoa,
}: {
  supabase: SupabaseClient;
  /** Quem está vendo (secretário, coordenador ou SS). */
  pessoa: PessoaLogada;
}) {
  const congregacao = pessoa.congregacao?.nome;
  const coordenador = ehCoordenador(pessoa);
  const editaGrupos = coordenador || ehSecretario(pessoa);
  const designa = (f: FuncaoApp) =>
    f === "coordenador" ? coordenador : f === "secretario" ? ehSecretario(pessoa) : ehSuperintendenteServico(pessoa);

  const [pessoasRes, gruposRes, servosRes, historicoRes, editoresRes, congregacaoRes] = await Promise.all([
    supabase
      .from("pessoas")
      .select("id, nome, designacao, funcoes, ativo")
      .eq("congregacao_id", pessoa.congregacao_id)
      .order("nome")
      .overrideTypes<PessoaFuncao[], { merge: false }>(),
    supabase
      .from("grupos")
      .select("id, nome, superintendente_id")
      .eq("congregacao_id", pessoa.congregacao_id)
      .order("nome")
      .overrideTypes<Grupo[], { merge: false }>(),
    supabase
      .from("servos_designados")
      .select("funcao, pessoa_id")
      .eq("congregacao_id", pessoa.congregacao_id)
      .overrideTypes<Servo[], { merge: false }>(),
    supabase
      .from("historico_funcoes")
      .select("id, pessoa_nome, funcao, grupo_nome, acao, feito_por_nome, feito_em")
      .eq("congregacao_id", pessoa.congregacao_id)
      .order("feito_em", { ascending: false })
      .order("id", { ascending: false })
      .limit(30)
      .overrideTypes<Historico[], { merge: false }>(),
    supabase
      .from("editores_designacoes")
      .select("pessoa_id")
      .eq("congregacao_id", pessoa.congregacao_id)
      .overrideTypes<{ pessoa_id: string }[], { merge: false }>(),
    supabase
      .from("congregacoes")
      .select("comissao_aceita_servos")
      .eq("id", pessoa.congregacao_id)
      .maybeSingle<{ comissao_aceita_servos: boolean }>(),
  ]);
  const aceitaServos = congregacaoRes.data?.comissao_aceita_servos ?? false;

  const erro = pessoasRes.error ?? gruposRes.error ?? servosRes.error;
  if (erro) throw new Error(`Erro ao carregar a administração: ${erro.message}`);
  if (historicoRes.error) console.error("Erro ao carregar o histórico de funções:", historicoRes.error);
  if (editoresRes.error) console.error("Erro ao carregar os editores de designações:", editoresRes.error);

  const pessoas = pessoasRes.data ?? [];
  const grupos = gruposRes.data ?? [];
  const historico = historicoRes.data ?? [];
  const servos = new Map((servosRes.data ?? []).map((s) => [s.funcao, s.pessoa_id]));
  const nomeDe = (id: string | null | undefined) => pessoas.find((p) => p.id === id)?.nome;
  const ativos = pessoas.filter((p) => p.ativo);
  const com = (funcao: Pessoa["funcoes"][number]) => ativos.find((p) => p.funcoes.includes(funcao)) ?? null;
  const atuais = {
    coordenador: com("coordenador"),
    secretario: com("secretario"),
    ss: com("superintendente_servico"),
  };

  // Secretário e SS: anciãos ativos (com as funções que já têm, para avisar do acúmulo).
  // Com a autorização do coordenador (migração 046), servos ministeriais também podem ser secretário ou SS.
  const anciaos: OpcaoPessoa[] = ativos
    .filter((p) => p.designacao === "anciao" || (aceitaServos && p.designacao === "servo_ministerial"))
    .map((p) => ({
      id: p.id,
      nome: p.nome,
      detalhe:
        [p.designacao === "servo_ministerial" ? "Servo ministerial" : "", p.funcoes.map((f) => ROTULO_FUNCAO[f]).join(", ")]
          .filter(Boolean)
          .join(" · ") || undefined,
    }));

  // Superintendente de grupo: anciãos e servos ativos; quem já é continua na lista.
  const designados = new Set(grupos.map((g) => g.superintendente_id));
  const superintendentes: OpcaoPessoa[] = pessoas
    .filter((p) => (p.ativo && p.designacao !== "publicador") || designados.has(p.id))
    .map((p) => ({ id: p.id, nome: p.nome, detalhe: ROTULO_DESIGNACAO[p.designacao] }));

  // Funções de servo: anciãos e servos ativos.
  const elegiveisServos: OpcaoPessoa[] = ativos
    .filter((p) => p.designacao !== "publicador")
    .map((p) => ({ id: p.id, nome: p.nome, detalhe: ROTULO_DESIGNACAO[p.designacao] }));

  return (
    <>
      <section className="card space-y-5 p-5 sm:p-6">
        <div>
          <h3 className="font-semibold">Funções da congregação</h3>
          {!coordenador && (
            <p className="mt-1 text-sm text-slate-500">Designadas pelo coordenador da congregação.</p>
          )}
        </div>

        <Funcao rotulo="Coordenador" nome={atuais.coordenador?.nome}>
          <p className="text-xs text-slate-500">Definido pelo administrador da instalação.</p>
        </Funcao>

        {coordenador ? (
          <>
            <Designacao
              id="funcao-secretario"
              rotulo="Secretário"
              acao={designarFuncao}
              ocultos={{ funcao: "secretario" }}
              atualId={atuais.secretario?.id ?? null}
              opcoes={anciaos}
            />
            <Designacao
              id="funcao-ss"
              rotulo="Superintendente de serviço"
              acao={designarFuncao}
              ocultos={{ funcao: "superintendente_servico" }}
              atualId={atuais.ss?.id ?? null}
              opcoes={anciaos}
              nenhum="Nenhum"
            />
            <p className="flex items-start gap-2 rounded-lg border border-primaria-100 bg-primaria-50/60 px-3 py-2.5 text-sm text-primaria-800">
              <Info className="mt-0.5 size-4 shrink-0" />
              {aceitaServos ? "Anciãos e servos ministeriais aparecem na lista." : "Só anciãos aparecem na lista."} Ao designar
              alguém, quem tinha a função deixa de tê-la.
            </p>
            <ComissaoServos ligado={aceitaServos} />
          </>
        ) : (
          <>
            <Funcao rotulo="Secretário" nome={atuais.secretario?.nome} />
            <Funcao rotulo="Superintendente de serviço" nome={atuais.ss?.nome} />
          </>
        )}
      </section>

      {coordenador && <SegurancaDoisFatores supabase={supabase} pessoa={pessoa} />}

      <section className="card space-y-5 p-5 sm:p-6">
        <div>
          <h3 className="font-semibold">Contas, publicações, territórios e manutenção</h3>
          <p className="mt-1 text-sm text-slate-500">
            Anciãos ou servos ministeriais. Cada função é designada por quem a supervisiona.
          </p>
        </div>
        {SERVOS.map((s) =>
          designa(s.designadoPor) ? (
            <Designacao
              key={s.funcao}
              id={`servo-${s.funcao}`}
              rotulo={ROTULO_FUNCAO_SERVO[s.funcao]}
              acao={designarServo}
              ocultos={{ funcao: s.funcao }}
              atualId={servos.get(s.funcao) ?? null}
              opcoes={elegiveisServos}
              nenhum="Ninguém"
            />
          ) : (
            <Funcao key={s.funcao} rotulo={ROTULO_FUNCAO_SERVO[s.funcao]} nome={nomeDe(servos.get(s.funcao))}>
              <p className="text-xs text-slate-500">{s.texto}</p>
            </Funcao>
          ),
        )}
      </section>

      <section className="card space-y-4 p-5 sm:p-6">
        <div>
          <h3 className="font-semibold">Editores de Designações</h3>
          <p className="mt-1 text-sm text-slate-500">
            Até três pessoas. Editam as reuniões, o campo, a limpeza e os indicadores e som; o coordenador e o
            secretário os escolhem.
          </p>
        </div>
        <EditoresDesignacoes
          editores={(editoresRes.data ?? []).map((e) => ({ id: e.pessoa_id, nome: nomeDe(e.pessoa_id) ?? "—" }))}
          opcoes={ativos.map((p) => ({ id: p.id, nome: p.nome }))}
          podeEditar={editaGrupos}
        />
      </section>

      <section className="card space-y-5 p-5 sm:p-6">
        <div>
          <h3 className="font-semibold">Superintendentes de grupo</h3>
          <p className="mt-1 text-sm text-slate-500">O coordenador e o secretário podem alterá-los.</p>
        </div>
        {grupos.length === 0 ? (
          <p className="text-sm text-slate-500">
            Nenhum grupo cadastrado. O secretário cria os grupos na aba Grupos.
          </p>
        ) : !editaGrupos ? (
          grupos.map((g) => (
            <Funcao
              key={g.id}
              rotulo={nomeDoGrupo(g.nome, grupos.length, congregacao)}
              nome={nomeDe(g.superintendente_id)}
            />
          ))
        ) : (
          grupos.map((g) => (
            <Designacao
              key={g.id}
              id={`grupo-${g.id}`}
              rotulo={nomeDoGrupo(g.nome, grupos.length, congregacao)}
              acao={designarSuperintendenteGrupo}
              ocultos={{ grupo_id: String(g.id) }}
              atualId={g.superintendente_id}
              opcoes={superintendentes}
              nenhum="Sem superintendente"
            />
          ))
        )}
      </section>

      <section className="card p-5 sm:p-6">
        <h3 className="flex items-center gap-2 font-semibold">
          <History className="size-4 text-slate-400" />
          Histórico
        </h3>
        {historico.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Nenhuma alteração registrada ainda.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {historico.map((h) => (
              <li key={h.id} className="py-2.5">
                <p className="text-slate-800">
                  <span className="font-medium">{h.pessoa_nome}</span>{" "}
                  {h.acao === "designado" ? "designado" : "deixou de ser"} {NOME_FUNCAO[h.funcao]}
                  {h.grupo_nome ? ` (${h.grupo_nome})` : ""}
                </p>
                <p className="text-xs text-slate-500">
                  {formatarData(h.feito_em)} ·{" "}
                  {h.feito_por_nome ? `por ${h.feito_por_nome}` : "direto no banco de dados"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Funcao({ rotulo, nome, children }: { rotulo: string; nome?: string; children?: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="label">{rotulo}</p>
      <p className="flex items-center gap-2 text-sm text-slate-700">
        <UserRound className="size-4 shrink-0 text-slate-400" />
        {nome ?? <span className="text-slate-400">Ninguém designado</span>}
      </p>
      {children}
    </div>
  );
}
