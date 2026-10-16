// Gera os ícones do app a partir de scripts/icones/pena.svg (pena dourada
// sobre o verde do app). Rode de novo se o desenho mudar:
//   node scripts/icones/gerar.mjs
// Usa o sharp, que já vem instalado com o Next.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import sharp from "sharp";

// As mesmas cores do tema (app/globals.css): primaria-600 e dourado.
const VERDE = "#173d35";
const DOURADO = "#d8c39a";
const raiz = new URL("../../", import.meta.url);
const caminho = (p) => new URL(p, raiz);

const original = readFileSync(caminho("scripts/icones/pena.svg"), "utf8");
const pena = [...original.matchAll(/<path[^>]*\/>/g)].map((m) => m[0]).join("");
// viewBox do desenho original: "6.2 7.0 96.5 96.5"
const VB = { x: 6.2, y: 7.0, lado: 96.5 };

/**
 * Quadrado verde (arredondado ou não) com a pena dourada ocupando `escala`
 * do lado, centralizada.
 */
function svgIcone({ arredondado, escala }) {
  const L = 512;
  const s = L * escala;
  const d = (L - s) / 2;
  const k = s / VB.lado;
  const raio = arredondado ? Math.round(L * 0.22) : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L} ${L}">
  <rect width="${L}" height="${L}" rx="${raio}" fill="${VERDE}"/>
  <g fill="${DOURADO}" transform="translate(${d} ${d}) scale(${k.toFixed(4)}) translate(${-VB.x} ${-VB.y})">${pena}</g>
</svg>
`;
}

const png = (svg, px) => sharp(Buffer.from(svg)).resize(px, px).png().toBuffer();

/** .ico com imagens PNG dentro (aceito por todos os navegadores atuais). */
function ico(imagens) {
  const cabecalho = Buffer.alloc(6 + 16 * imagens.length);
  cabecalho.writeUInt16LE(0, 0);
  cabecalho.writeUInt16LE(1, 2);
  cabecalho.writeUInt16LE(imagens.length, 4);
  let deslocamento = cabecalho.length;
  imagens.forEach(({ px, dados }, i) => {
    const e = 6 + 16 * i;
    cabecalho.writeUInt8(px >= 256 ? 0 : px, e);
    cabecalho.writeUInt8(px >= 256 ? 0 : px, e + 1);
    cabecalho.writeUInt16LE(1, e + 4);
    cabecalho.writeUInt16LE(32, e + 6);
    cabecalho.writeUInt32LE(dados.length, e + 8);
    cabecalho.writeUInt32LE(deslocamento, e + 12);
    deslocamento += dados.length;
  });
  return Buffer.concat([cabecalho, ...imagens.map((i) => i.dados)]);
}

// Favicon: arredondado; a pena um pouco maior para aparecer em 16 px.
const favicon = svgIcone({ arredondado: true, escala: 0.86 });
writeFileSync(caminho("app/icon.svg"), favicon);
writeFileSync(
  caminho("app/favicon.ico"),
  ico(await Promise.all([16, 32, 48].map(async (px) => ({ px, dados: await png(favicon, px) })))),
);

// iPhone: quadrado inteiro (o sistema arredonda os cantos).
writeFileSync(caminho("app/apple-icon.png"), await png(svgIcone({ arredondado: false, escala: 0.72 }), 180));

// Android / instalação pelo navegador (manifesto).
mkdirSync(caminho("public/icones/"), { recursive: true });
const comum = svgIcone({ arredondado: true, escala: 0.76 });
writeFileSync(caminho("public/icones/icone-192.png"), await png(comum, 192));
writeFileSync(caminho("public/icones/icone-512.png"), await png(comum, 512));
// "maskable": o Android recorta em círculo ou outras formas; a pena fica na
// zona segura (círculo central de 80%).
writeFileSync(
  caminho("public/icones/icone-maskable-512.png"),
  await png(svgIcone({ arredondado: false, escala: 0.56 }), 512),
);

// Ícone pequeno da barra de notificações do Android: só a silhueta, branca
// sobre fundo transparente (o sistema aplica a cor).
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g fill="#fff" transform="translate(51 51) scale(${(410 / VB.lado).toFixed(4)}) translate(${-VB.x} ${-VB.y})">${pena}</g></svg>`;
writeFileSync(caminho("public/icones/badge-96.png"), await png(badge, 96));

console.log("Ícones gerados.");
