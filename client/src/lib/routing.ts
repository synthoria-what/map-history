// Native route creation & optimization engine for Cultural Chelyabinsk.
//
// Builds real street/footpath-following routes across Chelyabinsk with a
// three-tier waterfall so routing works reliably in every environment:
//   1. Yandex Maps native multiRouter.MultiRoute (when API key & module exist)
//   2. Real OSM/OSRM street & footpath routing graph (pedestrian / auto)
//   3. Offline direct geometric polyline + urban detour estimation
//
// Also includes Nearest-Neighbor + 2-opt open-path TSP optimization to
// shorten multi-stop walking routes while preserving the chosen start point.

export type LatLon = [number, number];
export type RoutingMode = 'pedestrian' | 'auto' | 'masstransit';
export type RouteEngineSource = 'yandex' | 'osrm' | 'direct';

export interface NativeRouteResult {
  coordinates: LatLon[];
  distanceMeters: number;
  durationSeconds: number;
  source: RouteEngineSource;
  mode: RoutingMode;
}

// Structural types for Yandex Maps JS API obtained via @pbe/react-yandex-maps
// (avoids importing non-existent runtime package 'yandex-maps').
export interface YMapsEvent {
  get: (key: string) => unknown;
}

export interface YMapsMapInstance {
  setCenter: (center: LatLon, zoom?: number, options?: { duration?: number }) => void;
  setBounds: (
    bounds: [LatLon, LatLon],
    options?: { checkZoomRange?: boolean; zoomMargin?: number | number[]; duration?: number },
  ) => void;
  getZoom: () => number;
  container: { fitToViewport: () => void };
  events: {
    add: (event: string, handler: (e: YMapsEvent) => void) => void;
    remove: (event: string, handler: (e: YMapsEvent) => void) => void;
  };
  geoObjects: {
    add: (obj: unknown) => void;
    remove: (obj: unknown) => void;
  };
}

interface YMapsMultiRoutePath {
  geometry?: {
    getCoordinates?: () => number[][];
  } | null;
}

interface YMapsMultiRouteActiveRoute {
  getPaths: () => { each: (cb: (path: YMapsMultiRoutePath) => void) => void };
  properties?: {
    get: (key: string, fallback?: unknown) => { value?: number } | undefined;
  };
}

interface YMapsMultiRouteInstance {
  getActiveRoute: () => YMapsMultiRouteActiveRoute | null;
  model?: {
    events?: {
      add: (event: string, cb: () => void) => void;
      remove: (event: string, cb: () => void) => void;
    };
  };
  events?: {
    add: (event: string, cb: () => void) => void;
    remove: (event: string, cb: () => void) => void;
  };
}

export interface YMapsApi {
  multiRouter?: {
    MultiRoute: new (
      model: {
        referencePoints: number[][];
        params?: { routingMode?: RoutingMode; results?: number };
      },
      options?: Record<string, unknown>,
    ) => YMapsMultiRouteInstance;
  };
}

// ---------------------------------------------------------------------------
// Distance, bounds, formatting & Russian transliteration
// ---------------------------------------------------------------------------

const EARTH_RADIUS_M = 6371000;

export function haversineMeters(a: LatLon, b: LatLon): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function totalPathMeters(points: LatLon[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += haversineMeters(points[i - 1], points[i]);
  }
  return total;
}

export function estimateDurationSeconds(distanceMeters: number, mode: RoutingMode): number {
  if (distanceMeters <= 0) return 0;
  // Realistic urban speeds: walking ~4.6 km/h, driving ~28 km/h, transit ~18 km/h + wait
  if (mode === 'auto') {
    return Math.round((distanceMeters / 1000 / 28) * 3600);
  }
  if (mode === 'masstransit') {
    return Math.round((distanceMeters / 1000 / 18) * 3600) + 300;
  }
  return Math.round((distanceMeters / 1000 / 4.6) * 3600);
}

export function formatDistanceRu(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 м';
  if (meters < 1000) {
    return `${Math.round(meters / 10) * 10} м`;
  }
  const km = meters / 1000;
  return `${km.toFixed(km < 10 ? 1 : 0).replace('.', ',')} км`;
}

export function formatDurationRu(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) {
    return `${totalMinutes} мин`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours} ч ${mins} мин` : `${hours} ч`;
}

export function computeBounds(points: LatLon[]): [LatLon, LatLon] | null {
  if (points.length === 0) return null;
  let minLat = points[0][0];
  let maxLat = points[0][0];
  let minLon = points[0][1];
  let maxLon = points[0][1];

  for (const [lat, lon] of points) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }

  // Ensure a small non-zero span when all points coincide
  if (Math.abs(maxLat - minLat) < 0.0005) {
    minLat -= 0.0012;
    maxLat += 0.0012;
  }
  if (Math.abs(maxLon - minLon) < 0.0005) {
    minLon -= 0.0018;
    maxLon += 0.0018;
  }

  return [
    [minLat, minLon],
    [maxLat, maxLon],
  ];
}

// ---------------------------------------------------------------------------
// Stop Order Optimization (Nearest-Neighbor + 2-opt open-path TSP)
// ---------------------------------------------------------------------------

export function optimizeRouteStops<T extends { coords: LatLon | null }>(
  stops: T[],
): {
  stops: T[];
  originalMeters: number;
  optimizedMeters: number;
  savedMeters: number;
} {
  const withCoords = stops.filter((s): s is T & { coords: LatLon } => s.coords !== null);
  const withoutCoords = stops.filter((s) => s.coords === null);

  if (withCoords.length < 3) {
    const dist = totalPathMeters(withCoords.map((s) => s.coords));
    return { stops, originalMeters: dist, optimizedMeters: dist, savedMeters: 0 };
  }

  const originalMeters = totalPathMeters(withCoords.map((s) => s.coords));

  // 1. Nearest-Neighbor starting from stop #0 (user's chosen anchor start point)
  const remaining = withCoords.slice(1);
  const ordered: Array<T & { coords: LatLon }> = [withCoords[0]];

  while (remaining.length > 0) {
    const current = ordered[ordered.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i += 1) {
      const d = haversineMeters(current.coords, remaining[i].coords);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }

  // 2. Exhaustive 2-opt refinement on open path (keeping index 0 fixed)
  const pathDist = (arr: Array<T & { coords: LatLon }>) => {
    let sum = 0;
    for (let i = 1; i < arr.length; i += 1) {
      sum += haversineMeters(arr[i - 1].coords, arr[i].coords);
    }
    return sum;
  };

  let best = ordered;
  let bestMeters = pathDist(best);
  let improved = true;
  let guard = 0;

  while (improved && guard < 100) {
    improved = false;
    guard += 1;
    for (let i = 1; i < best.length - 1; i += 1) {
      for (let j = i + 1; j < best.length; j += 1) {
        const candidate = [
          ...best.slice(0, i),
          ...best.slice(i, j + 1).reverse(),
          ...best.slice(j + 1),
        ];
        const candidateMeters = pathDist(candidate);
        if (candidateMeters + 1 < bestMeters) {
          best = candidate;
          bestMeters = candidateMeters;
          improved = true;
        }
      }
    }
  }

  // Only adopt new order if it actually shortens the path
  if (bestMeters + 5 >= originalMeters) {
    return {
      stops,
      originalMeters,
      optimizedMeters: originalMeters,
      savedMeters: 0,
    };
  }

  return {
    stops: [...best, ...withoutCoords],
    originalMeters,
    optimizedMeters: bestMeters,
    savedMeters: Math.max(0, originalMeters - bestMeters),
  };
}

// ---------------------------------------------------------------------------
// Multi-tier Native Route Builder (Yandex MultiRouter -> OSRM -> Direct)
// ---------------------------------------------------------------------------

const ROUTE_CACHE = new Map<string, NativeRouteResult>();
const MAX_CACHE_ENTRIES = 60;

function deduplicateConsecutive(points: LatLon[]): LatLon[] {
  const result: LatLon[] = [];
  for (const pt of points) {
    const prev = result[result.length - 1];
    if (!prev || haversineMeters(prev, pt) >= 8) {
      result.push(pt);
    }
  }
  return result;
}

function cacheKeyFor(points: LatLon[], mode: RoutingMode): string {
  return `${mode}:${points.map(([lat, lon]) => `${lat.toFixed(5)},${lon.toFixed(5)}`).join('|')}`;
}

function saveToCache(key: string, value: NativeRouteResult) {
  if (ROUTE_CACHE.size >= MAX_CACHE_ENTRIES) {
    const firstKey = ROUTE_CACHE.keys().next().value;
    if (firstKey) ROUTE_CACHE.delete(firstKey);
  }
  ROUTE_CACHE.set(key, value);
}

function buildYandexNativeRoute(
  ymapsApi: YMapsApi,
  points: LatLon[],
  mode: RoutingMode,
  timeoutMs = 3500,
): Promise<NativeRouteResult | null> {
  return new Promise((resolve) => {
    if (!ymapsApi.multiRouter?.MultiRoute) {
      resolve(null);
      return;
    }

    let settled = false;
    const finish = (res: NativeRouteResult | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(res);
    };

    const timer = window.setTimeout(() => finish(null), timeoutMs);

    try {
      const multiRoute = new ymapsApi.multiRouter.MultiRoute(
        {
          referencePoints: points.map(([lat, lon]) => [lat, lon]),
          params: { routingMode: mode, results: 1 },
        },
        { boundsAutoApply: false },
      );

      const handleSuccess = () => {
        const activeRoute = multiRoute.getActiveRoute();
        if (!activeRoute) return;

        const coords: LatLon[] = [];
        try {
          activeRoute.getPaths().each((pathObj) => {
            const raw = pathObj.geometry?.getCoordinates?.();
            if (Array.isArray(raw)) {
              for (const pair of raw) {
                if (Array.isArray(pair) && pair.length >= 2) {
                  coords.push([Number(pair[0]), Number(pair[1])]);
                }
              }
            }
          });
        } catch {
          // Ignore malformed path geometry
        }

        if (coords.length >= 2) {
          const distProp = activeRoute.properties?.get('distance');
          const durProp = activeRoute.properties?.get('duration');
          const distanceMeters = distProp?.value ?? totalPathMeters(coords);
          const durationSeconds = durProp?.value ?? estimateDurationSeconds(distanceMeters, mode);
          finish({
            coordinates: coords,
            distanceMeters,
            durationSeconds,
            source: 'yandex',
            mode,
          });
        }
      };

      const handleError = () => finish(null);

      multiRoute.model?.events?.add('requestsuccess', handleSuccess);
      multiRoute.model?.events?.add('requestfail', handleError);
      multiRoute.events?.add('update', handleSuccess);
    } catch {
      finish(null);
    }
  });
}

async function queryOsrmEndpoint(
  baseUrl: string,
  points: LatLon[],
  mode: RoutingMode,
  signal?: AbortSignal,
): Promise<NativeRouteResult | null> {
  const coordList = points.map(([lat, lon]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join(';');
  const url = `${baseUrl}/${coordList}?overview=full&geometries=geojson&steps=false`;

  const timeoutController = new AbortController();
  const timer = window.setTimeout(() => timeoutController.abort(), 5000);
  const onParentAbort = () => timeoutController.abort();
  signal?.addEventListener('abort', onParentAbort);

  try {
    const res = await fetch(url, { signal: timeoutController.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      code?: string;
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: number[][] };
      }>;
    };

    const route = data.routes?.[0];
    const rawCoords = route?.geometry?.coordinates;
    if (!route || !Array.isArray(rawCoords) || rawCoords.length < 2) return null;

    const coordinates: LatLon[] = rawCoords.map(([lon, lat]) => [lat, lon]);
    const distanceMeters =
      typeof route.distance === 'number' && route.distance > 0
        ? route.distance
        : totalPathMeters(coordinates);

    // Use OSRM duration for driving, and realistic urban pace for walking/transit
    const durationSeconds =
      mode === 'auto' && typeof route.duration === 'number' && route.duration > 0
        ? Math.round(route.duration)
        : estimateDurationSeconds(distanceMeters, mode);

    return {
      coordinates,
      distanceMeters,
      durationSeconds,
      source: 'osrm',
      mode,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

async function buildOsrmRoute(
  points: LatLon[],
  mode: RoutingMode,
  signal?: AbortSignal,
): Promise<NativeRouteResult | null> {
  // Prefer dedicated FOSSGIS pedestrian/car OSRM servers (accurate footpaths & pedestrian streets)
  const endpoints =
    mode === 'auto'
      ? [
          'https://routing.openstreetmap.de/routed-car/route/v1/driving',
          'https://router.project-osrm.org/route/v1/driving',
        ]
      : [
          'https://routing.openstreetmap.de/routed-foot/route/v1/foot',
          'https://router.project-osrm.org/route/v1/foot',
        ];

  for (const endpoint of endpoints) {
    if (signal?.aborted) return null;
    const result = await queryOsrmEndpoint(endpoint, points, mode, signal);
    if (result) return result;
  }
  return null;
}

export async function buildNativeRoute(opts: {
  points: LatLon[];
  mode?: RoutingMode;
  ymapsApi?: YMapsApi | null;
  signal?: AbortSignal;
}): Promise<NativeRouteResult> {
  const mode: RoutingMode = opts.mode ?? 'pedestrian';
  const distinct = deduplicateConsecutive(opts.points);

  if (distinct.length < 2) {
    return {
      coordinates: distinct,
      distanceMeters: 0,
      durationSeconds: 0,
      source: 'direct',
      mode,
    };
  }

  const key = cacheKeyFor(distinct, mode);
  const cached = ROUTE_CACHE.get(key);
  if (cached) return cached;

  // Tier 1: Native Yandex MultiRouter (only when a Yandex API key is configured)
  const hasYandexApiKey = Boolean((import.meta.env.VITE_YANDEX_API_KEY || '').trim());
  if (hasYandexApiKey && opts.ymapsApi?.multiRouter?.MultiRoute) {
    const yandexResult = await buildYandexNativeRoute(opts.ymapsApi, distinct, mode);
    if (opts.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (yandexResult) {
      saveToCache(key, yandexResult);
      return yandexResult;
    }
  }

  // Tier 2: Real street & footpath OSRM routing graph
  const osrmResult = await buildOsrmRoute(distinct, mode, opts.signal);
  if (opts.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  if (osrmResult) {
    saveToCache(key, osrmResult);
    return osrmResult;
  }

  // Tier 3: Offline direct geometric polyline + realistic urban detour factor
  const rawMeters = totalPathMeters(distinct);
  const adjustedMeters = Math.round(rawMeters * 1.22);
  return {
    coordinates: distinct,
    distanceMeters: adjustedMeters,
    durationSeconds: estimateDurationSeconds(adjustedMeters, mode),
    source: 'direct',
    mode,
  };
}

// ---------------------------------------------------------------------------
// Lightweight reverse geocode for map-clicked custom waypoints
// ---------------------------------------------------------------------------

const STREET_ABBR: [RegExp, string][] = [
  [/^улица\s+/i, 'ул. '],
  [/\s+улица$/i, ' ул.'],
  [/^проспект\s+/i, 'пр-т '],
  [/\s+проспект$/i, ' пр-т'],
  [/^переулок\s+/i, 'пер. '],
  [/^бульвар\s+/i, 'б-р '],
  [/^площадь\s+/i, 'пл. '],
];

export async function reverseGeocodeLabel(lat: number, lon: number): Promise<string | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=ru&lat=${lat}&lon=${lon}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      name?: string;
      address?: Record<string, string>;
    };
    if (data.name && data.name.trim()) return data.name.trim();
    const a = data.address || {};
    let street = a.road || a.pedestrian || a.footway || a.square || '';
    for (const [re, short] of STREET_ABBR) street = street.replace(re, short);
    if (street) return a.house_number ? `${street}, ${a.house_number}` : street;
    return a.amenity || a.building || a.tourism || a.leisure || a.park || null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
