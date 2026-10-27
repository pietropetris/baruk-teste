import { BookOpen, Landmark, type LucideIcon } from "lucide-react";
import { AREAS_SERVO, type ServoComArea } from "@/lib/notificacoes/funcoes";
import type { Aba } from "../_visao/abas-area";

// Ícones das áreas próprias dos servos (menu, cabeçalho e abas do secretário).
export const ICONE_AREA: Record<ServoComArea, LucideIcon> = {
  servo_contas: Landmark,
  servo_publicacoes: BookOpen,
};

/** Abas extras da Visão Congregacional para o secretário que também é servo. */
export function abasDasAreas(areas: ServoComArea[]): Aba[] {
  return AREAS_SERVO.filter((a) => areas.includes(a.servo)).map((a) => ({
    href: a.hrefSecretario,
    rotulo: a.rotulo,
    icone: ICONE_AREA[a.servo],
  }));
}
