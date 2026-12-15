const number = new Intl.NumberFormat('pt-BR');
const date = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : number.format(value);
}

/** Datas do OBIS vêm como "2019-08-14". Sem dia conhecido, mostramos só o ano. */
export function formatRecordDate(eventDate: string | null, year: number | null): string {
  if (eventDate) return date.format(new Date(`${eventDate}T00:00:00Z`));
  return year ? `${year} (dia não informado)` : 'Data não informada';
}

export function formatDepth(meters: number | null | undefined): string {
  if (meters === null || meters === undefined) return 'Profundidade não informada';
  return `${number.format(Math.round(meters))} m`;
}

export function formatCoordinate(lat: number, lon: number): string {
  const ns = lat < 0 ? 'S' : 'N';
  const ew = lon < 0 ? 'W' : 'E';
  return `${Math.abs(lat).toFixed(3)}° ${ns}, ${Math.abs(lon).toFixed(3)}° ${ew}`;
}

/** "há 3 anos", para deixar explícito que o registro é histórico. */
export function yearsAgo(year: number | null, now = new Date()): string {
  if (!year) return '';
  const diff = now.getUTCFullYear() - year;
  if (diff <= 0) return 'este ano';
  if (diff === 1) return 'há 1 ano';
  return `há ${diff} anos`;
}
