import { ConservationStatus, SpeciesGroup } from './models';

/**
 * Famílias usadas no mapa. Oito grupos não se distinguem só por cor num gráfico de
 * dispersão, então o mapa agrupa em quatro famílias e cada uma tem cor E formato próprios.
 * Paleta validada com o validador de daltonismo (modo escuro, superfície #071a2b).
 */
export type Family = 'cetaceans' | 'elasmobranchs' | 'turtles' | 'others';

export interface FamilyInfo {
  id: Family;
  label: string;
  color: string;
  shape: 'circle' | 'diamond' | 'triangle' | 'square';
}

export const FAMILIES: readonly FamilyInfo[] = [
  { id: 'cetaceans', label: 'Cetáceos e sirênios', color: '#338ced', shape: 'circle' },
  { id: 'elasmobranchs', label: 'Tubarões e raias', color: '#d28e05', shape: 'diamond' },
  { id: 'turtles', label: 'Tartarugas marinhas', color: '#0aac23', shape: 'triangle' },
  { id: 'others', label: 'Peixes e aves', color: '#e24d8b', shape: 'square' },
];

export interface GroupInfo {
  label: string;
  plural: string;
  family: Family;
}

export const GROUPS: Record<SpeciesGroup, GroupInfo> = {
  whale: { label: 'Baleia', plural: 'Baleias', family: 'cetaceans' },
  dolphin: { label: 'Golfinho', plural: 'Golfinhos', family: 'cetaceans' },
  sirenian: { label: 'Sirênio', plural: 'Sirênios', family: 'cetaceans' },
  shark: { label: 'Tubarão', plural: 'Tubarões', family: 'elasmobranchs' },
  ray: { label: 'Raia', plural: 'Raias', family: 'elasmobranchs' },
  seaTurtle: { label: 'Tartaruga', plural: 'Tartarugas', family: 'turtles' },
  fish: { label: 'Peixe', plural: 'Peixes', family: 'others' },
  seabird: { label: 'Ave marinha', plural: 'Aves marinhas', family: 'others' },
};

export const GROUP_ORDER: readonly SpeciesGroup[] = [
  'whale', 'dolphin', 'sirenian', 'shark', 'ray', 'seaTurtle', 'fish', 'seabird',
];

export function familyOf(group: SpeciesGroup): FamilyInfo {
  const id = GROUPS[group].family;
  return FAMILIES.find((f) => f.id === id)!;
}

export interface StatusInfo {
  code: string;
  label: string;
  /** Posição na escala da IUCN, de 0 (dados insuficientes) a 5 (criticamente em perigo). */
  rank: number;
  level: 'neutral' | 'good' | 'warning' | 'serious' | 'critical';
}

export const STATUSES: Record<ConservationStatus, StatusInfo> = {
  dataDeficient: { code: 'DD', label: 'Dados insuficientes', rank: 0, level: 'neutral' },
  leastConcern: { code: 'LC', label: 'Pouco preocupante', rank: 1, level: 'good' },
  nearThreatened: { code: 'NT', label: 'Quase ameaçada', rank: 2, level: 'warning' },
  vulnerable: { code: 'VU', label: 'Vulnerável', rank: 3, level: 'serious' },
  endangered: { code: 'EN', label: 'Em perigo', rank: 4, level: 'critical' },
  criticallyEndangered: { code: 'CR', label: 'Criticamente em perigo', rank: 5, level: 'critical' },
};

export const STATUS_SCALE: readonly ConservationStatus[] = [
  'leastConcern', 'nearThreatened', 'vulnerable', 'endangered', 'criticallyEndangered',
];
