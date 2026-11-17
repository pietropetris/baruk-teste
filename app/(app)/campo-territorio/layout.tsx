import { AreaTerritorios } from "../territorios/layout";

// As mesmas abas da área Territórios (a rota continua a de sempre: o service worker,
// os lembretes e as notificações apontam para ela).
export default function CampoTerritorioLayout({ children }: { children: React.ReactNode }) {
  return <AreaTerritorios>{children}</AreaTerritorios>;
}
