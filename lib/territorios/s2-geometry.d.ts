// Tipos mínimos do pacote s2-geometry (só o que a importação da VIDA usa).
declare module "s2-geometry" {
  export const S2: {
    latLngToKey(lat: number, lng: number, nivel: number): string;
    keyToId(chave: string): string;
  };
}
