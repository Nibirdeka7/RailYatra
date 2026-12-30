/**
 * Normalized alias and legacy-name map resolving common misspellings,
 * airport codes, and historical Indian city names to canonical station codes.
 */
const STATION_ALIAS_TO_CODE: Readonly<Record<string, string>> = {
  // New Delhi
  delhi: 'NDLS',
  dehli: 'NDLS',
  dilli: 'NDLS',
  'new delhi': 'NDLS',
  del: 'NDLS',

  // Bengaluru
  bangalore: 'SBC',
  banglore: 'SBC',
  bengaluru: 'SBC',
  bengalooru: 'SBC',
  bangalor: 'SBC',
  blr: 'SBC',
  'ksr bengaluru': 'SBC',

  // Mumbai
  bombay: 'BCT',
  mumbai: 'BCT',
  mubai: 'BCT',
  bom: 'BCT',
  'mumbai central': 'BCT',

  // Kolkata / Howrah
  calcutta: 'HWH',
  kolkata: 'HWH',
  kolkatta: 'HWH',
  howrah: 'HWH',
  howra: 'HWH',
  haora: 'HWH',
  ccu: 'HWH',

  // Chennai
  madras: 'MAS',
  chennai: 'MAS',
  chenai: 'MAS',
  maa: 'MAS',

  // Prayagraj
  allahabad: 'PRYJ',
  prayag: 'PRYJ',
  prayagraj: 'PRYJ',
  prayagaj: 'PRYJ',

  // Varanasi
  varanasi: 'BSB',
  banaras: 'BSB',
  benaras: 'BSB',
  kashi: 'BSB',

  // Pt. DD Upadhyaya / Mughalsarai
  mughalsarai: 'DDU',
  mugalsarai: 'DDU',
  mgs: 'DDU',

  // Guwahati
  guwahati: 'GHY',
  guwhati: 'GHY',
  gauhati: 'GHY',
  gohati: 'GHY',

  // Kanpur
  kanpur: 'CNB',
  kanpr: 'CNB',
  cawnpore: 'CNB',

  // Jaipur
  jaipur: 'JP',
  japur: 'JP',

  // Patna
  patna: 'PNBE',

  // Hyderabad
  hyderabad: 'HYB',
  hyderabd: 'HYB',
  secunderabad: 'HYB',

  // Pune
  pune: 'PUNE',
  poona: 'PUNE',

  // Agra
  agra: 'AGC',

  // Mathura
  mathura: 'MTJ',

  // New Jalpaiguri / Siliguri
  siliguri: 'NJP',
  jalpaiguri: 'NJP',
  'new jalpaiguri': 'NJP',

  // Thiruvananthapuram (external legacy alias)
  trivandrum: 'TVC',
  thiruvananthapuram: 'TVC',
};

export function resolveStationAliasCode(input: string): string | null {
  const normalized = input.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) {
    return null;
  }
  return STATION_ALIAS_TO_CODE[normalized] ?? null;
}
