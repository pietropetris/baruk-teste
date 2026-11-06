// Copia o worker do MapLibre para public/maplibre/ (o build não o empacota).
// Roda antes de `next dev` e `next build` (predev/prebuild no package.json);
// a página de Territórios aponta o MapLibre para ele (setWorkerUrl).
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const destino = join(raiz, "public", "maplibre");
mkdirSync(destino, { recursive: true });
copyFileSync(
  join(raiz, "node_modules", "maplibre-gl", "dist", "maplibre-gl-worker.mjs"),
  join(destino, "maplibre-gl-worker.js"),
);
