/**
 * Inteiro de um campo de formulário. Vazio vira 0; texto que não é inteiro
 * não negativo, ou acima de `max`, vira null (erro de validação).
 */
export function inteiro(valor: FormDataEntryValue | null, max: number): number | null {
  const texto = String(valor ?? "").trim();
  if (texto === "") return 0;
  if (!/^\d+$/.test(texto)) return null;
  const n = Number(texto);
  return n <= max ? n : null;
}
