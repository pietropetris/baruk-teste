"use server";

import { refresh } from "next/cache";
import { mensagemDoBanco, secretarioDaAcao } from "@/lib/permissoes";
import { UFS } from "@/lib/types";

// Telefone, endereço e contato de emergência da pessoa (tabela contatos, só
// o secretário). A data da última alteração do endereço é do banco.

const CAMPOS = [
  "telefone",
  "cep",
  "logradouro",
  "numero",
  "complemento",
  "bairro",
  "cidade",
  "uf",
  "emergencia_nome",
  "emergencia_telefone",
  "emergencia_parentesco",
] as const;
type Campo = (typeof CAMPOS)[number];

export type ValoresContato = Record<Campo, string> & {
  emergencia_testemunha: boolean;
};

export type ContatoState = {
  status: "idle" | "sucesso" | "erro";
  mensagem?: string;
  /** Valores enviados, para o formulário não perder o que foi digitado em caso de erro. */
  valores?: ValoresContato;
};

const LIMITES: Record<Campo, number> = {
  telefone: 30,
  cep: 9,
  logradouro: 200,
  numero: 20,
  complemento: 100,
  bairro: 100,
  cidade: 100,
  uf: 2,
  emergencia_nome: 120,
  emergencia_telefone: 30,
  emergencia_parentesco: 50,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Telefone: dígitos, espaços, parênteses, "+" e "-", com 8 a 15 dígitos. */
function telefoneValido(t: string): boolean {
  const digitos = t.replace(/\D/g, "").length;
  return /^[\d\s()+-]+$/.test(t) && digitos >= 8 && digitos <= 15;
}

export async function salvarContato(_prev: ContatoState, formData: FormData): Promise<ContatoState> {
  const pessoaId = String(formData.get("pessoa_id") ?? "");
  const valores = {
    ...(Object.fromEntries(
      CAMPOS.map((c) => [
        c,
        String(formData.get(c) ?? "")
          .trim()
          .replace(/\s+/g, " "),
      ]),
    ) as Record<Campo, string>),
    emergencia_testemunha: formData.get("emergencia_testemunha") === "on",
  };
  valores.uf = valores.uf.toUpperCase();
  const falha = (mensagem: string): ContatoState => ({
    status: "erro",
    mensagem,
    valores,
  });
  const v = valores;

  if (!UUID.test(pessoaId)) return falha("Pessoa inválida.");
  for (const c of CAMPOS) {
    if (v[c].length > LIMITES[c]) return falha("Algum campo passou do tamanho máximo.");
  }
  if (v.telefone && !telefoneValido(v.telefone)) return falha("Telefone inválido. Use DDD e número.");
  if (v.emergencia_telefone && !telefoneValido(v.emergencia_telefone)) {
    return falha("Telefone do contato de emergência inválido. Use DDD e número.");
  }
  if (v.cep) {
    const digitos = v.cep.replace(/\D/g, "");
    if (digitos.length !== 8 || !/^[\d.\s-]+$/.test(v.cep)) return falha("CEP inválido (8 dígitos).");
    v.cep = `${digitos.slice(0, 5)}-${digitos.slice(5)}`;
  }
  if (v.uf && !(UFS as readonly string[]).includes(v.uf)) return falha("Estado (UF) inválido.");
  const temEmergencia = Boolean(v.emergencia_telefone || v.emergencia_parentesco);
  if (temEmergencia && !v.emergencia_nome) return falha("Informe o nome do contato de emergência.");
  if (v.emergencia_nome && !v.emergencia_telefone) {
    return falha("Informe o telefone do contato de emergência.");
  }

  const ctx = await secretarioDaAcao();
  if (!ctx) return falha("Apenas o secretário pode alterar contatos.");

  const dados = {
    ...Object.fromEntries(CAMPOS.map((c) => [c, v[c] || null])),
    emergencia_testemunha: v.emergencia_nome ? v.emergencia_testemunha : false,
  };
  const { error } = await ctx.supabase
    .from("contatos")
    .upsert({ pessoa_id: pessoaId, ...dados }, { onConflict: "pessoa_id" });

  if (error) {
    console.error("Erro ao salvar contato:", error);
    return falha(mensagemDoBanco(error, "Não foi possível salvar os contatos."));
  }

  refresh();
  return { status: "sucesso", mensagem: "Contatos salvos." };
}
