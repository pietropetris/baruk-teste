import type { Metadata } from "next";
import { AreaServo } from "../_servos/area";

export const metadata: Metadata = { title: "Publicações" };

// Lembretes do servo de publicações numa área própria (migração 024; ver _servos/area.tsx).
export default function Pagina() {
  return <AreaServo servo="servo_publicacoes" abaDoSecretario={false} />;
}
