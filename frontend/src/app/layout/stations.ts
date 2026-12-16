export interface Station {
  path: string;
  label: string;
  depth: number;
}

/** Os módulos são estações de mergulho: cada um mora numa profundidade. */
export const STATIONS: Station[] = [
  { path: '/painel', label: 'Painel', depth: 0 },
  { path: '/expedicoes', label: 'Expedições', depth: 5 },
  { path: '/mapa', label: 'Mapa', depth: 120 },
  { path: '/especies', label: 'Espécies', depth: 400 },
  { path: '/oceanografia', label: 'Oceanografia', depth: 700 },
  { path: '/acustica', label: 'Acústica', depth: 1000 },
];
