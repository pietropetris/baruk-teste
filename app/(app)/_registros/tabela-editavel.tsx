"use client";

import { Fragment, useActionState, useId, useState } from "react";
import { CircleAlert, CircleCheck, FileUp, LoaderCircle, PencilLine, Save } from "lucide-react";
import type { ServicoIntegral } from "@/lib/types";
import { MenuAcoes } from "../_visao/menu-acoes";
import { CamposRelatorio, type RelatorioMes } from "./campos-relatorio";
import { salvarRelatoriosEmMassa, type EdicaoState } from "./actions";
import { ExportarRegistros } from "./exportar-registros";
import { MesEditavel } from "./mes-editavel";

const inicial: EdicaoState = { status: "idle" };

export type LinhaRegistro = {
  mes: string;
  rotulo: string;
  futuro: boolean;
  /** Células do mês já renderizadas no servidor (modo normal). */
  celulas: React.ReactNode;
  /** Linhas de observação abaixo do mês (modo normal). */
  extras: React.ReactNode;
  relatorio?: RelatorioMes;
  observacaoSecretario?: string | null;
};

/**
 * Tabela do registro na área do secretário. Modo normal: lápis em cada mês.
 * "Editar todos" (menu ⋮): os campos de todos os meses viram editáveis, na
 * ordem de tabulação Serviço → Horas/Participou → Estudos → mês seguinte.
 */
export function TabelaEditavel({
  pessoaId,
  pessoaNome,
  anoMinimo,
  anoAtual,
  servicoIntegral,
  mesAberto,
  cabecalho,
  linhas,
  rodape,
}: {
  pessoaId: string;
  pessoaNome: string;
  /** Ano de serviço mais antigo com relatórios (exportação). */
  anoMinimo: number;
  anoAtual: number;
  servicoIntegral: ServicoIntegral | null;
  mesAberto?: string;
  /** Células <th> do cabeçalho, exceto a última (ações). */
  cabecalho: React.ReactNode;
  linhas: LinhaRegistro[];
  /** Células <td> do rodapé, exceto a última. */
  rodape: React.ReactNode;
}) {
  const [emMassa, setEmMassa] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [estado, salvar, salvando] = useActionState(async (prev: EdicaoState, formData: FormData) => {
    const r = await salvarRelatoriosEmMassa(prev, formData);
    if (r.status === "sucesso") setEmMassa(false);
    return r;
  }, inicial);
  const formId = useId();
  const colunas = 6;

  return (
    <>
      {exportando && (
        <ExportarRegistros
          anoMinimo={anoMinimo}
          anoAtual={anoAtual}
          pessoaFixa={{ id: pessoaId, nome: pessoaNome }}
          onFechar={() => setExportando(false)}
        />
      )}
      <section className={`card overflow-hidden ${emMassa ? "ring-2 ring-primaria-200" : ""}`}>
        {emMassa && (
          <div className="flex items-center gap-2 border-b border-primaria-100 bg-primaria-50 px-4 py-2.5 text-sm text-primaria-800 sm:px-5">
            <PencilLine className="size-4 shrink-0" />
            Editando todos os meses. Use Tab para avançar entre os campos.
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                {cabecalho}
                <th className="w-12 pr-3 text-right normal-case">
                  {emMassa ? (
                    <span className="sr-only">Ações</span>
                  ) : (
                    <span className="inline-flex">
                      <MenuAcoes
                        rotulo="Ações do registro"
                        itens={[
                          {
                            rotulo: "Editar todos",
                            icone: PencilLine,
                            onSelect: () => setEmMassa(true),
                          },
                          {
                            rotulo: "Exportar",
                            icone: FileUp,
                            onSelect: () => setExportando(true),
                          },
                        ]}
                      />
                    </span>
                  )}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {emMassa
                ? linhas.map((l) => <LinhaEmMassa key={l.mes} linha={l} formId={formId} />)
                : linhas.map((l) =>
                    l.futuro ? (
                      <Fragment key={l.mes}>
                        <tr className="text-slate-400">
                          {l.celulas}
                          <td />
                        </tr>
                        {l.extras}
                      </Fragment>
                    ) : (
                      <MesEditavel
                        key={l.mes}
                        colunas={colunas}
                        celulas={l.celulas}
                        extras={l.extras}
                        pessoaId={pessoaId}
                        mes={l.mes}
                        rotuloMes={l.rotulo}
                        servicoIntegral={servicoIntegral}
                        relatorio={l.relatorio}
                        observacaoSecretario={l.observacaoSecretario}
                        abertoInicial={l.mes === mesAberto}
                      />
                    ),
                  )}
            </tbody>
            {!emMassa && (
              <tfoot className="border-t border-slate-200 bg-slate-50/60 font-semibold">
                <tr>
                  {rodape}
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {emMassa && (
          <form
            id={formId}
            action={salvar}
            className="flex flex-wrap items-center gap-3 border-t border-slate-200 bg-slate-50/60 px-4 py-3 sm:px-5"
          >
            <input type="hidden" name="pessoa_id" value={pessoaId} />
            {linhas
              .filter((l) => !l.futuro)
              .map((l) => (
                <input key={l.mes} type="hidden" name="meses" value={l.mes} />
              ))}
            <button type="submit" disabled={salvando} className="btn-primary">
              {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
              {salvando ? "Salvando…" : "Salvar tudo"}
            </button>
            <button type="button" disabled={salvando} onClick={() => setEmMassa(false)} className="btn-secondary">
              Cancelar
            </button>
            {estado.status === "erro" && (
              <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
                <CircleAlert className="size-4 shrink-0" />
                {estado.mensagem}
              </p>
            )}
          </form>
        )}

        {!emMassa && estado.status === "sucesso" && (
          <p
            role="status"
            className="flex items-center gap-1.5 border-t border-slate-200 px-4 py-2.5 text-sm text-emerald-700 sm:px-5"
          >
            <CircleCheck className="size-4 shrink-0" />
            {estado.mensagem}
          </p>
        )}
      </section>
    </>
  );
}

/** Um mês no modo "Editar todos". Os campos pertencem ao formulário pelo atributo form. */
function LinhaEmMassa({ linha, formId }: { linha: LinhaRegistro; formId: string }) {
  if (linha.futuro) {
    return (
      <tr className="text-slate-400">
        <td className="px-4 py-2.5 font-medium sm:px-5">{linha.rotulo}</td>
        <td className="px-2 py-2.5" colSpan={5}>
          —
        </td>
      </tr>
    );
  }

  return (
    <tr>
      <td className="px-4 py-2 font-medium whitespace-nowrap sm:px-5">{linha.rotulo}</td>
      <td className="px-2 py-2 text-xs text-slate-500">{linha.relatorio ? "Enviado" : "—"}</td>
      <CamposRelatorio formId={formId} chave={linha.mes} rotulo={`em ${linha.rotulo}`} relatorio={linha.relatorio} />
      <td />
    </tr>
  );
}
