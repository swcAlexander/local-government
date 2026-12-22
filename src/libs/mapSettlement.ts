export type SettlementLookup =
  | { status: 'found'; latitude: number; longitude: number }
  | { status: 'not-found' | 'ambiguous' };

export interface MapPoint {
  latitude: number;
  longitude: number;
}

export interface ManualMapLocation extends MapPoint {
  katottg: string;
  settlement: string;
}

const MAX_RESULTS = 20;
const MAX_DISTANCE_METRES = 3000;

export function normalizeKatottg(value: string) {
  const code = value.trim().toUpperCase();
  return /^UA\d{17}$/.test(code) ? code : null;
}

export function normalizeLocationIdentity(value: string | undefined) {
  return (value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('uk-UA');
}

export function parseMapPoint(value: unknown): MapPoint | null {
  if (!value || typeof value !== 'object') return null;
  const { latitude, longitude } = value as Record<string, unknown>;
  if (
    typeof latitude !== 'number' || typeof longitude !== 'number'
    || !Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180
  ) return null;
  return { latitude, longitude };
}

export function getManualMapLocation(user: {
  katottg?: string;
  settlement?: string;
  manualMapLocation?: ManualMapLocation;
}): MapPoint | null {
  const manual = user.manualMapLocation;
  if (
    !manual || typeof manual.katottg !== 'string' || typeof manual.settlement !== 'string'
    || normalizeLocationIdentity(manual.katottg) !== normalizeLocationIdentity(user.katottg)
    || normalizeLocationIdentity(manual.settlement) !== normalizeLocationIdentity(user.settlement)
  ) return null;
  return parseMapPoint(manual);
}

function distanceMetres(a: MapPoint, b: MapPoint) {
  const radians = (value: number) => value * Math.PI / 180;
  const deltaLat = radians(b.latitude - a.latitude);
  const deltaLng = radians(b.longitude - a.longitude);
  const value = Math.sin(deltaLat / 2) ** 2
    + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(deltaLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, value)));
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
  if (results.bindings.length > MAX_RESULTS) return { status: 'ambiguous' };

  const points: MapPoint[] = [];
  let placeId: string | undefined;
  for (const binding of results.bindings) {
    const place = binding?.place?.value;
    const coordinate = binding?.coord?.value;
    if (typeof place !== 'string' || !place || typeof coordinate !== 'string') {
      throw new Error('Invalid Wikidata response');
    }
    if (placeId && placeId !== place) return { status: 'ambiguous' };
    placeId = place;
    const match = /^Point\((-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)\)$/.exec(coordinate);
    if (!match) throw new Error('Invalid Wikidata coordinates');
    const point = parseMapPoint({ longitude: Number(match[1]), latitude: Number(match[2]) });
    if (!point) throw new Error('Invalid Wikidata coordinates');
    if (points.some((other) => distanceMetres(point, other) > MAX_DISTANCE_METRES)) {
      return { status: 'ambiguous' };
    }
    points.push(point);
  }
  points.sort((a, b) => a.latitude - b.latitude || a.longitude - b.longitude);
  return { status: 'found', ...points[0] };
}
