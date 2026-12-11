import { AreaTerritorios } from "../territorios/layout";

// Área Serviço de Campo: Horários (saídas de campo e testemunho público juntos) e Editar programação.
export default function CampoLayout({ children }: { children: React.ReactNode }) {
  return <AreaTerritorios>{children}</AreaTerritorios>;
}
