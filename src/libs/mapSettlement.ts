export type SettlementLookup =
  | { status: 'found'; latitude: number; longitude: number }
  | { status: 'not-found' | 'ambiguous' };

export function normalizeKatottg(value: string) {
  const code = value.trim().toUpperCase();
  return /^UA\d{17}$/.test(code) ? code : null;
}

export function parseSettlementResults(data: unknown): SettlementLookup {
  if (!data || typeof data !== 'object' || !('results' in data)) {
    throw new Error('Invalid Wikidata response');
  }
  const results = data.results;
  if (!results || typeof results !== 'object' || !('bindings' in results) || !Array.isArray(results.bindings)) {
    throw new Error('Invalid Wikidata response');
  }
  if (results.bindings.length === 0) return { status: 'not-found' };
  if (results.bindings.length !== 1) return { status: 'ambiguous' };
  const coordinate = results.bindings[0]?.coord?.value;
  if (typeof coordinate !== 'string') throw new Error('Invalid Wikidata coordinates');
  const match = /^Point\((-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)\)$/.exec(coordinate);
  if (!match) throw new Error('Invalid Wikidata coordinates');
  const longitude = Number(match[1]);
  const latitude = Number(match[2]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    throw new Error('Invalid Wikidata coordinates');
  }
  return { status: 'found', latitude, longitude };
}
