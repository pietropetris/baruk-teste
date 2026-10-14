import { CircleAlert } from "lucide-react";

/** Login sem cadastro ativo ligado (ou falha ao ler o cadastro). */
export function CadastroIndisponivel({ userId, erro }: { userId: string; erro?: string }) {
  return (
    <div className="card mx-auto max-w-xl space-y-3 p-6 text-sm">
      <h1 className="flex items-center gap-2 text-lg font-semibold text-amber-700">
        <CircleAlert className="size-5" />
        {erro ? "Não foi possível carregar seu cadastro" : "Seu acesso ainda não está liberado"}
      </h1>
      <p className="text-slate-600">
        {erro
          ? "A consulta ao seu cadastro retornou um erro:"
          : "Este login não está ligado a nenhum cadastro ativo da congregação. Fale com o secretário e informe o código abaixo."}
      </p>
      {erro && (
        <pre className="overflow-x-auto rounded-lg bg-slate-100 p-3 text-xs text-slate-700">
          {erro}
        </pre>
      )}
      <p className="text-slate-500">
        Código do seu login:{" "}
        <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{userId}</code>
      </p>
    </div>
  );
}
