import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Map, ObjectManager, Placemark, Polyline, YMaps, ZoomControl } from '@pbe/react-yandex-maps';
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Car,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Clock,
  Compass,
  Footprints,
  Heart,
  Layers,
  List,
  Loader2,
  MapPin,
  MapPinPlus,
  Maximize2,
  PanelLeftOpen,
  Plus,
  Route as RouteIcon,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '@/context';
import type { LayerKey, Place, Route as CulturalRoute } from '@/types';
import { api, STATIC_ROUTES, type CulturalRouteDto } from '@/api';
import { showToast } from '@/utils';
import { getMarkerIcon, MAP_FILTERS } from '@/lib/markers';
import {
  buildNativeRoute,
  computeBounds,
  formatDistanceRu,
  formatDurationRu,
  optimizeRouteStops,
  reverseGeocodeLabel,
  type LatLon,
  type NativeRouteResult,
  type RoutingMode,
  type YMapsApi,
  type YMapsEvent,
  type YMapsMapInstance,
} from '@/lib/routing';
import { EraTimelineScrubber } from '@/components/effects/EraTimelineScrubber';
import { GradualBlur } from '@/components/effects/GradualBlur';
import { ScrollJourneyLine } from '@/components/effects/ScrollJourneyLine';

const StoryDrawer = lazy(() =>
  import('@/components/StoryDrawer').then((m) => ({ default: m.StoryDrawer })),
);

type SheetMode = 'collapsed' | 'list' | 'detail';
type RouteDrawerTab = 'curated' | 'builder';

interface CustomWaypoint {
  key: string;
  title: string;
  desc: string;
  placeId: string | null;
  coords: LatLon;
}

const INITIAL_CENTER: LatLon = [55.1644, 61.4065];
const YANDEX_MAPS_KEY = import.meta.env.VITE_YANDEX_API_KEY?.trim();
const YMAPS_QUERY = {
  ...(YANDEX_MAPS_KEY ? { apikey: YANDEX_MAPS_KEY } : {}),
  lang: 'ru_RU' as const,
};
const MAP_MODULES = YANDEX_MAPS_KEY ? ['multiRouter.MultiRoute'] : [];
const MAP_DEFAULT_STATE = { center: INITIAL_CENTER, zoom: 14 };
const MAP_OPTIONS = { suppressMapOpenBlock: true };
const OM_OPTIONS = { clusterize: false, geoObjectOpenBalloonOnClick: false };
const OM_OBJECTS = { preset: 'islands#icon' };
const ZOOM_CONTROL_OPTIONS = { size: 'small' as const, position: { right: 16, bottom: 44 } };

function makeWaypoint(partial: Omit<CustomWaypoint, 'key'>): CustomWaypoint {
  return {
    key: Math.random().toString(36).slice(2, 10),
    ...partial,
  };
}

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true,
  );

  useEffect(() => {
    const mql = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

interface RouteMarkerItem {
  key: string;
  num: number;
  title: string;
  coords: LatLon;
  draggable?: boolean;
}

interface YandexMapCanvasProps {
  features: Array<{
    type: string;
    id: string;
    geometry: { type: string; coordinates: LatLon };
    properties: { placeId: string; hintContent: string };
    options: {
      iconLayout: string;
      iconImageHref: string;
      iconImageSize: number[];
      iconImageOffset: number[];
    };
  }>;
  routeOpen: boolean;
  routePolylineCoords: LatLon[];
  routeIsNative: boolean;
  routeStops: RouteMarkerItem[];
  activeColor: string;
  onMapRef: (map: YMapsMapInstance | null) => void;
  onYmapsLoad: (ymapsApi: YMapsApi) => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onOmRef: (om: any) => void;
  onRouteStopDragEnd?: (key: string, coords: LatLon) => void;
}

const YandexMapCanvas = memo(function YandexMapCanvas({
  features,
  routeOpen,
  routePolylineCoords,
  routeIsNative,
  routeStops,
  activeColor,
  onMapRef,
  onYmapsLoad,
  onOmRef,
  onRouteStopDragEnd,
}: YandexMapCanvasProps) {
  const polylineOptions = useMemo(
    () => ({
      strokeColor: activeColor,
      strokeWidth: routeIsNative ? 5 : 3,
      strokeOpacity: routeIsNative ? 0.92 : 0.72,
      strokeStyle: routeIsNative ? 'solid' : 'shortdash',
    }),
    [activeColor, routeIsNative],
  );

  const handleMapRef = useCallback(
    (ref: unknown) => {
      onMapRef((ref as YMapsMapInstance | null) ?? null);
    },
    [onMapRef],
  );

  const handleLoad = useCallback(
    (apiObj: unknown) => {
      onYmapsLoad(apiObj as YMapsApi);
    },
    [onYmapsLoad],
  );

  return (
    <div className="map-canvas-wrap">
      <YMaps query={YMAPS_QUERY}>
        <Map
          defaultState={MAP_DEFAULT_STATE}
          modules={MAP_MODULES}
          onLoad={handleLoad}
          instanceRef={handleMapRef}
          width="100%"
          height="100%"
          options={MAP_OPTIONS}
        >
          <ObjectManager
            instanceRef={onOmRef}
            features={features}
            options={OM_OPTIONS}
            objects={OM_OBJECTS}
          />

          {routeOpen && routePolylineCoords.length >= 2 && (
            <Polyline geometry={routePolylineCoords} options={polylineOptions} />
          )}

          {routeOpen &&
            routeStops.map((stop) => (
              <Placemark
                key={stop.key}
                geometry={stop.coords}
                properties={{
                  iconContent: String(stop.num),
                  hintContent: `${stop.num}. ${stop.title}`,
                }}
                options={{
                  draggable: Boolean(stop.draggable),
                  preset: stop.draggable
                    ? 'islands#redCircleIcon'
                    : 'islands#darkGreenCircleIcon',
                }}
                onDragEnd={
                  stop.draggable && onRouteStopDragEnd
                    ? (e: unknown) => {
                        const ev = e as YMapsEvent;
                        const target = ev.get('target') as {
                          geometry?: { getCoordinates?: () => LatLon };
                        };
                        const coords = target?.geometry?.getCoordinates?.();
                        if (coords) onRouteStopDragEnd(stop.key, coords);
                      }
                    : undefined
                }
              />
            ))}

          <ZoomControl options={ZOOM_CONTROL_OPTIONS} />
        </Map>
      </YMaps>
    </div>
  );
});

export function MapPage() {
  const {
    places,
    currentPlaceId,
    selectPlace,
    currentLayer,
    setLayer,
    activeFilter,
    setFilter,
    focusPlace,
    setFocusPlace,
    favorites,
    toggleFavorite,
    openPlaceModal,
    user,
  } = useApp();

  const location = useLocation();
  const reduced = useReducedMotion();
  const isDesktop = useIsDesktop();

  const [search, setSearch] = useState('');
  const [mapInstance, setMapInstance] = useState<YMapsMapInstance | null>(null);
  const [ymapsApi, setYmapsApi] = useState<YMapsApi | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [objectManager, setObjectManager] = useState<any>(null);
  const mapInstanceRef = useRef<YMapsMapInstance | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const omInstanceRef = useRef<any>(null);

  const handleMapRef = useCallback((map: YMapsMapInstance | null) => {
    if (map !== mapInstanceRef.current) {
      mapInstanceRef.current = map;
      setMapInstance(map);
    }
  }, []);

  const handleYmapsLoad = useCallback((ymapsObj: YMapsApi) => {
    setYmapsApi(ymapsObj);
  }, []);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleOmRef = useCallback((om: any) => {
    if (om !== omInstanceRef.current) {
      omInstanceRef.current = om;
      setObjectManager(om);
    }
  }, []);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [routeOpen, setRouteOpen] = useState(false);
  const [routeTab, setRouteTab] = useState<RouteDrawerTab>('curated');
  const [availableRoutes, setAvailableRoutes] = useState<CulturalRouteDto[]>([]);
  const [route, setRoute] = useState<CulturalRoute | CulturalRouteDto | null>(null);
  const [routingMode, setRoutingMode] = useState<RoutingMode>('pedestrian');
  const [routeResult, setRouteResult] = useState<NativeRouteResult | null>(null);
  const [routingBusy, setRoutingBusy] = useState(false);
  const [customStops, setCustomStops] = useState<CustomWaypoint[]>([]);

  const [storyOpen, setStoryOpen] = useState(false);
  const [storyMounted, setStoryMounted] = useState(false);
  const [sheetMode, setSheetMode] = useState<SheetMode>('collapsed');
  const [heartBurstId, setHeartBurstId] = useState<string | null>(null);

  const routeScrollRef = useRef<HTMLDivElement>(null);

  const currentPlace = useMemo(
    () => places.find((p) => p.id === currentPlaceId) ?? null,
    [places, currentPlaceId],
  );

  const isHistory = currentLayer === 'history';
  const activeColor = isHistory ? '#b3261e' : '#1c1a17';
  const isCustomBuilderActive = routeOpen && routeTab === 'builder';
  const requestedSlugRef = useRef<string | null>(null);

  // Load all published routes for the map drawer & sidebar teaser
  useEffect(() => {
    let active = true;
    void api.culturalRoutes.list().then((res) => {
      if (!active) return;
      const list: CulturalRouteDto[] =
        res.ok && res.data.length > 0
          ? res.data
          : STATIC_ROUTES.map((r) => ({
              ...r,
              dbId: 0,
              slug: r.id,
              description: '',
              status: 'published' as const,
              stops: r.stops.map((s) => ({ ...s, coords: null })),
            }));
      setAvailableRoutes(list);
      setRoute((prev) => {
        if (requestedSlugRef.current) {
          const matched = list.find((r) => r.slug === requestedSlugRef.current);
          if (matched) return matched;
        }
        return prev ?? list[0] ?? null;
      });
    });
    return () => {
      active = false;
    };
  }, []);

  // Open route drawer automatically if navigated from RoutesPage with state or ?route=<slug>
  useEffect(() => {
    const state = location.state as
      | { openRoute?: boolean; routeSlug?: string; openCustomRoute?: boolean }
      | null;
    const params = new URLSearchParams(location.search);
    const querySlug = params.get('route');

    if (state?.openCustomRoute) {
      selectPlace(null);
      setRouteTab('builder');
      setRouteOpen(true);
      return;
    }

    const targetSlug = state?.routeSlug || querySlug;
    if (state?.openRoute || targetSlug) {
      selectPlace(null);
      setRouteTab('curated');
      setRouteOpen(true);
      if (targetSlug) {
        requestedSlugRef.current = targetSlug;
        void api.culturalRoutes.getById(targetSlug).then((res) => {
          if (res.ok && requestedSlugRef.current === targetSlug) {
            setRoute(res.data);
          }
        });
      }
    }
  }, [location.state, location.search, selectPlace]);

  useEffect(() => {
    if (currentPlaceId) {
      setSheetMode('detail');
    }
  }, [currentPlaceId]);

  useEffect(() => {
    if (routeOpen && routeTab === 'curated' && !route && availableRoutes.length > 0) {
      const target =
        (requestedSlugRef.current
          ? availableRoutes.find((r) => r.slug === requestedSlugRef.current)
          : undefined) ?? availableRoutes[0];
      setRoute(target);
    }
  }, [routeOpen, routeTab, route, availableRoutes]);

  // Resolve curated route stops with coordinates
  const curatedStopMarkers = useMemo<RouteMarkerItem[]>(() => {
    if (!route) return [];
    const stops = (route as CulturalRouteDto).stops ?? (route as CulturalRoute).stops ?? [];
    return stops
      .map((stop) => {
        const coords =
          (stop as { coords?: LatLon | null }).coords ??
          places.find((p) => p.id === stop.placeId)?.coords;
        return coords
          ? { key: `curated-${route.id}-${stop.num}`, num: stop.num, title: stop.title, coords }
          : null;
      })
      .filter((s): s is RouteMarkerItem => s !== null);
  }, [route, places]);

  const customStopMarkers = useMemo<RouteMarkerItem[]>(
    () =>
      customStops.map((s, idx) => ({
        key: s.key,
        num: idx + 1,
        title: s.title,
        coords: s.coords,
        draggable: true,
      })),
    [customStops],
  );

  const activeRouteMarkers = useMemo<RouteMarkerItem[]>(
    () => (routeTab === 'builder' ? customStopMarkers : curatedStopMarkers),
    [routeTab, customStopMarkers, curatedStopMarkers],
  );

  const activeStopCoords = useMemo<LatLon[]>(
    () => activeRouteMarkers.map((s) => s.coords),
    [activeRouteMarkers],
  );

  const routeStopsKey = useMemo(
    () => activeStopCoords.map((c) => `${c[0].toFixed(5)},${c[1].toFixed(5)}`).join('|'),
    [activeStopCoords],
  );

  const fitActiveRoute = useCallback(
    (coordsOverride?: LatLon[]) => {
      if (!mapInstance) return;
      const pts =
        coordsOverride && coordsOverride.length >= 2
          ? coordsOverride
          : routeResult && routeResult.coordinates.length >= 2
            ? routeResult.coordinates
            : activeStopCoords;
      const bounds = computeBounds(pts);
      if (bounds) {
        mapInstance.setBounds(bounds, { checkZoomRange: true, zoomMargin: 64, duration: 360 });
      }
    },
    [mapInstance, routeResult, activeStopCoords],
  );

  // Build / refresh native street-following route when active stops or mode change
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    abortRef.current?.abort();
    if (!routeOpen || activeStopCoords.length < 2) {
      setRouteResult(null);
      setRoutingBusy(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setRoutingBusy(true);

    void buildNativeRoute({
      points: activeStopCoords,
      mode: routingMode,
      ymapsApi,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setRouteResult(res);
        if (routeTab === 'curated' && mapInstance) {
          const bounds = computeBounds(
            res.coordinates.length >= 2 ? res.coordinates : activeStopCoords,
          );
          if (bounds) {
            mapInstance.setBounds(bounds, { checkZoomRange: true, zoomMargin: 72, duration: 380 });
          }
        }
      })
      .catch(() => {
        // Ignore AbortError
      })
      .finally(() => {
        if (!controller.signal.aborted) setRoutingBusy(false);
      });

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeStopsKey, routeOpen, routingMode, ymapsApi, routeTab]);

  // Custom route builder actions
  const addPlaceToCustomRoute = useCallback((place: Place) => {
    setCustomStops((prev) => [
      ...prev,
      makeWaypoint({
        title: place.shortTitle || place.title,
        desc: place.address,
        placeId: place.id,
        coords: place.coords,
      }),
    ]);
    showToast(`Добавлено в маршрут: ${place.shortTitle || place.title}`);
  }, []);

  const handleCustomStopDragEnd = useCallback((key: string, coords: LatLon) => {
    setCustomStops((prev) => prev.map((s) => (s.key === key ? { ...s, coords } : s)));
  }, []);

  const moveCustomStop = useCallback((key: string, dir: -1 | 1) => {
    setCustomStops((prev) => {
      const idx = prev.findIndex((s) => s.key === key);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
      return copy;
    });
  }, []);

  const removeCustomStop = useCallback((key: string) => {
    setCustomStops((prev) => prev.filter((s) => s.key !== key));
  }, []);

  const optimizeCustomStops = useCallback(() => {
    if (customStops.length < 3) {
      showToast('Добавьте минимум 3 точки для оптимизации порядка');
      return;
    }
    const res = optimizeRouteStops(customStops);
    if (res.savedMeters > 0) {
      setCustomStops(res.stops);
      showToast(`Маршрут оптимизирован: короче на ${formatDistanceRu(res.savedMeters)}`);
    } else {
      showToast('Порядок остановок уже оптимален');
    }
  }, [customStops]);

  const displayedPlaces = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return places;
    return places.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.shortTitle.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        (p.today?.desc || '').toLowerCase().includes(q) ||
        (p.history?.desc || '').toLowerCase().includes(q),
    );
  }, [places, search]);

  useEffect(() => {
    if (focusPlace && mapInstance) {
      mapInstance.setCenter(focusPlace.coords, 16, { duration: 400 });
      setFocusPlace(null);
    }
  }, [focusPlace, mapInstance, setFocusPlace]);

  // Map click: adds waypoint in Custom Builder mode, otherwise opens PlaceModal
  useEffect(() => {
    if (!mapInstance) return;
    const handler = (e: YMapsEvent) => {
      const coords = e.get('coords') as LatLon | undefined;
      if (!coords) return;

      if (isCustomBuilderActive) {
        const waypointKey = Math.random().toString(36).slice(2, 10);
        setCustomStops((prev) => [
          ...prev,
          {
            key: waypointKey,
            title: `Точка #${prev.length + 1}`,
            desc: `${coords[0].toFixed(4)}, ${coords[1].toFixed(4)}`,
            placeId: null,
            coords,
          },
        ]);
        void reverseGeocodeLabel(coords[0], coords[1]).then((label) => {
          if (!label) return;
          setCustomStops((prev) =>
            prev.map((s) =>
              s.key === waypointKey && /^Точка #\d+$/.test(s.title)
                ? { ...s, title: label }
                : s,
            ),
          );
        });
        return;
      }

      if (!user) {
        showToast('Войдите в аккаунт, чтобы поставить свою метку');
        return;
      }
      openPlaceModal({
        id: 'new',
        type: 'user',
        category: 'other',
        title: '',
        shortTitle: '',
        address: '',
        coords,
        today: { desc: '' },
        history: { desc: '' },
      });
    };
    mapInstance.events.add('click', handler);
    return () => {
      mapInstance.events.remove('click', handler);
    };
  }, [mapInstance, user, openPlaceModal, isCustomBuilderActive]);

  const features = useMemo(() => {
    return displayedPlaces.map((place) => {
      const selected = place.id === currentPlaceId;
      return {
        type: 'Feature',
        id: place.id,
        geometry: {
          type: 'Point',
          coordinates: place.coords,
        },
        properties: {
          placeId: place.id,
          hintContent: place.shortTitle || place.title,
        },
        options: {
          iconLayout: 'default#image',
          iconImageHref: getMarkerIcon(place.category),
          iconImageSize: selected ? [56, 56] : [46, 46],
          iconImageOffset: selected ? [-28, -56] : [-23, -46],
        },
      };
    });
  }, [displayedPlaces, currentPlaceId]);

  useEffect(() => {
    if (!objectManager) return;
    const handleClick = (e: YMapsEvent) => {
      const objectId = e.get('objectId');
      if (objectId === undefined || objectId === null) return;
      const place = places.find((p) => String(p.id) === String(objectId));
      if (!place) return;

      if (isCustomBuilderActive) {
        addPlaceToCustomRoute(place);
        return;
      }

      setRouteOpen(false);
      selectPlace(place.id);
      mapInstance?.setCenter(place.coords, 16, { duration: 360 });
    };
    objectManager.objects.events.add('click', handleClick);
    return () => {
      objectManager.objects.events.remove('click', handleClick);
    };
  }, [objectManager, places, selectPlace, mapInstance, isCustomBuilderActive, addPlaceToCustomRoute]);

  const routeIsNative =
    routeResult !== null && routeResult.source !== 'direct' && routeResult.coordinates.length >= 2;
  const routePolylineCoords = useMemo<LatLon[]>(() => {
    if (!routeOpen) return [];
    if (routeResult && routeResult.coordinates.length >= 2) return routeResult.coordinates;
    return activeStopCoords;
  }, [routeOpen, routeResult, activeStopCoords]);

  const handleSelectPlace = useCallback(
    (place: Place) => {
      if (isCustomBuilderActive) {
        addPlaceToCustomRoute(place);
        mapInstance?.setCenter(place.coords, 16, { duration: 360 });
        return;
      }
      setRouteOpen(false);
      selectPlace(place.id);
      mapInstance?.setCenter(place.coords, 16, { duration: 380 });
    },
    [mapInstance, selectPlace, isCustomBuilderActive, addPlaceToCustomRoute],
  );

  const handleFavoriteClick = useCallback(
    (placeId: string) => {
      const adding = !favorites.includes(placeId);
      toggleFavorite(placeId);
      if (adding) {
        setHeartBurstId(placeId);
        window.setTimeout(() => setHeartBurstId(null), 550);
      }
    },
    [favorites, toggleFavorite],
  );

  const layerData = currentPlace ? currentPlace[currentLayer as LayerKey] : null;
  const hasTodayImg = !!currentPlace?.images?.today;
  const hasHistoryImg = !!currentPlace?.images?.history;
  const hasAnyImg = hasTodayImg || hasHistoryImg;
  const activeImgSrc = isHistory
    ? currentPlace?.images?.history || currentPlace?.images?.today || ''
    : currentPlace?.images?.today || currentPlace?.images?.history || '';
  const useSyntheticSepia = isHistory && !hasHistoryImg && hasTodayImg;

  const featuredRoute = availableRoutes[0] ?? route;

  return (
    <MotionConfig reducedMotion="user">
      <main
        id="main-content"
        className="relative h-full w-full flex-1 overflow-hidden"
        aria-label="Интерактивная карта «Культурный Челябинск 2027»"
      >
        {/* 1. Full-Bleed Yandex Map Canvas */}
        <YandexMapCanvas
          features={features}
          routeOpen={routeOpen}
          routePolylineCoords={routePolylineCoords}
          routeIsNative={routeIsNative}
          routeStops={activeRouteMarkers}
          activeColor={activeColor}
          onMapRef={handleMapRef}
          onYmapsLoad={handleYmapsLoad}
          onOmRef={handleOmRef}
          onRouteStopDragEnd={handleCustomStopDragEnd}
        />

        {/* 2. Desktop Left Collapsible Island (lg+ >= 1024px) */}
        {isDesktop && (
          <div className="pointer-events-none fixed top-[96px] bottom-5 left-4 z-30 flex">
            <AnimatePresence mode="wait" initial={false}>
              {sidebarCollapsed ? (
                <motion.button
                  key="sidebar-expand"
                  type="button"
                  initial={{ opacity: 0, x: -16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={{ duration: reduced ? 0 : 0.22 }}
                  onClick={() => setSidebarCollapsed(false)}
                  className="pointer-events-auto inline-flex h-11 cursor-pointer items-center gap-2 self-start rounded-full border border-border bg-card px-4 text-xs font-bold text-foreground shadow-lg transition-colors hover:border-foreground/50"
                >
                  <PanelLeftOpen className="size-4 text-accent" aria-hidden="true" />
                  <span>Список мест ({displayedPlaces.length})</span>
                </motion.button>
              ) : (
                <motion.aside
                  key="sidebar-panel"
                  initial={reduced ? { opacity: 0 } : { opacity: 0, x: -20 }}
                  animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, x: -24 }}
                  transition={{ duration: reduced ? 0 : 0.28, ease: [0.16, 1, 0.3, 1] }}
                  aria-label="Поиск и список культурных мест"
                  className="pointer-events-auto flex w-[296px] flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-[0_20px_48px_-16px_rgba(28,26,23,0.22)] [contain:layout_paint] xl:w-[332px]"
                >
                  <div className="flex items-center gap-2 border-b border-border/80 p-3.5">
                    <div className="relative flex-1">
                      <Search
                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Поиск мест и событий..."
                        aria-label="Поиск по местам и событиям"
                        className="min-h-[40px] w-full rounded-xl border border-border bg-background py-2 pr-8 pl-9 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                      />
                      {search && (
                        <button
                          type="button"
                          onClick={() => setSearch('')}
                          aria-label="Очистить поиск"
                          className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground hover:text-foreground"
                        >
                          <X className="size-3.5" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setSidebarCollapsed(true)}
                      title="Свернуть панель"
                      aria-label="Свернуть панель мест"
                      className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl border border-border bg-background text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
                    >
                      <ChevronLeft className="size-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div
                    className="flex flex-wrap gap-1.5 px-3.5 pt-3 pb-2"
                    role="group"
                    aria-label="Фильтр мест по категории"
                  >
                    {MAP_FILTERS.map((f) => {
                      const active = activeFilter === f.value;
                      return (
                        <button
                          key={f.value}
                          type="button"
                          onClick={() => setFilter(f.value)}
                          className={`min-h-[34px] cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                              : 'border-border bg-background text-foreground hover:border-foreground/45'
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between gap-2 px-4 py-1.5">
                    <span className="truncate font-mono text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase tabular-nums">
                      {isCustomBuilderActive
                        ? 'Нажмите, чтобы добавить'
                        : `Точки на карте · ${displayedPlaces.length}`}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {isHistory ? 'Архив' : '2027'}
                    </span>
                  </div>

                  <div className="relative flex-1 overflow-hidden">
                    <div className="flex h-full flex-col gap-1.5 overflow-y-auto px-3 pt-1 pb-10">
                      {displayedPlaces.length === 0 ? (
                        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-background/60 px-4 py-8 text-center">
                          <Compass className="mb-2 size-6 text-muted-foreground" />
                          <div className="text-sm font-semibold text-foreground">Ничего не найдено</div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Попробуйте другой запрос или сбросьте фильтр.
                          </p>
                        </div>
                      ) : (
                        displayedPlaces.map((place) => {
                          const active = place.id === currentPlaceId;
                          const badge = isHistory ? place.history?.badge : place.today?.badge;
                          return (
                            <button
                              key={place.id}
                              type="button"
                              onClick={() => handleSelectPlace(place)}
                              className={`group flex w-full cursor-pointer items-start gap-3 rounded-2xl border p-2.5 text-left transition-colors ${
                                active
                                  ? 'border-accent bg-background shadow-xs'
                                  : 'border-transparent bg-transparent hover:border-border hover:bg-background/70'
                              }`}
                            >
                              <img
                                src={getMarkerIcon(place.category)}
                                alt=""
                                width={32}
                                height={32}
                                decoding="async"
                                className="mt-0.5 size-8 shrink-0 transition-transform duration-200 group-hover:scale-105"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[13.5px] font-bold text-foreground">
                                  {place.shortTitle || place.title}
                                </div>
                                <div className="truncate text-[11.5px] text-muted-foreground">
                                  {place.address}
                                </div>
                                {badge && (
                                  <span
                                    className={`mt-1.5 inline-block rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                                      isHistory
                                        ? 'bg-accent/12 text-accent'
                                        : 'bg-muted text-foreground'
                                    }`}
                                  >
                                    {badge}
                                  </span>
                                )}
                              </div>
                              {isCustomBuilderActive && (
                                <span className="mt-1 grid size-6 shrink-0 place-items-center rounded-full bg-accent/12 text-accent">
                                  <Plus className="size-3.5" aria-hidden="true" />
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                    <GradualBlur position="bottom" height="2.75rem" strength={1.2} />
                  </div>

                  {/* Dynamic Route Teaser + Custom Builder Entry */}
                  <div className="shrink-0 border-t border-border/80 bg-primary p-4 text-primary-foreground">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-white/90 uppercase">
                        <RouteIcon className="size-3" aria-hidden="true" />
                        {availableRoutes.length > 1
                          ? `Маршруты · ${availableRoutes.length}`
                          : 'Маршрут месяца'}
                      </span>
                      <span className="font-mono text-[10px] text-white/70">
                        {featuredRoute?.duration || '3–4 ч'}
                      </span>
                    </div>
                    <div className="mt-2 truncate font-display text-xl leading-tight font-semibold text-white">
                      {featuredRoute?.title || 'Молодая семья с ребёнком'}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-white/75">
                      {featuredRoute?.budget || 'Бесплатно'} · {featuredRoute?.stops.length ?? 3}{' '}
                      ост.
                    </div>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          selectPlace(null);
                          if (featuredRoute) setRoute(featuredRoute);
                          setRouteTab('curated');
                          setRouteOpen(true);
                        }}
                        className="inline-flex min-h-[38px] flex-1 cursor-pointer items-center justify-between rounded-full bg-white/14 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/24"
                      >
                        <span>Открыть</span>
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          selectPlace(null);
                          setRouteTab('builder');
                          setRouteOpen(true);
                        }}
                        className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-white/25 bg-transparent px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/14"
                      >
                        <Sparkles className="size-3.5" aria-hidden="true" />
                        <span>Свой</span>
                      </button>
                    </div>
                  </div>
                </motion.aside>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* 4. Desktop Right Floating Landmark Card (lg+) */}
        {isDesktop && (
          <AnimatePresence>
            {currentPlace && !routeOpen && (
              <motion.article
                key={currentPlace.id}
                initial={reduced ? { opacity: 0 } : { opacity: 0, x: 24, scale: 0.98 }}
                animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0, scale: 1 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, x: 20, scale: 0.98 }}
                transition={{ duration: reduced ? 0 : 0.28, ease: [0.16, 1, 0.3, 1] }}
                aria-label={currentPlace.title}
                className="fixed top-[96px] right-4 z-30 flex max-h-[calc(100dvh-176px)] w-[336px] flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-[0_22px_54px_-16px_rgba(28,26,23,0.26)] [contain:layout_paint] xl:w-[372px]"
              >
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <img
                      src={getMarkerIcon(currentPlace.category)}
                      alt=""
                      width={24}
                      height={24}
                      decoding="async"
                      className="size-6 shrink-0"
                    />
                    <span
                      className={`truncate rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold ${
                        isHistory ? 'bg-accent/12 text-accent' : 'bg-muted text-foreground'
                      }`}
                    >
                      {layerData?.badge || (isHistory ? 'Что было раньше' : 'Сегодня · 2027')}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => selectPlace(null)}
                    aria-label="Закрыть карточку места"
                    className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border border-border bg-background text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4">
                  {hasAnyImg && activeImgSrc && (
                    <div className="mb-3.5 aspect-[16/10] overflow-hidden rounded-2xl border border-border bg-muted">
                      <img
                        key={`${currentPlace.id}-${currentLayer}`}
                        src={activeImgSrc}
                        alt={`${currentPlace.title} — ${isHistory ? 'архив' : 'сегодня'}`}
                        decoding="async"
                        style={
                          useSyntheticSepia
                            ? { filter: 'sepia(0.88) contrast(1.06) brightness(0.92)' }
                            : undefined
                        }
                        className="size-full object-cover"
                      />
                    </div>
                  )}

                  <h2 className="font-display text-2xl leading-[1.12] font-semibold tracking-tight text-foreground">
                    {currentPlace.title}
                  </h2>

                  <div className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                    <MapPin className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
                    <span>{currentPlace.address}</span>
                  </div>

                  <p className="mt-3 text-[13.5px] leading-relaxed text-foreground/85">
                    {layerData?.desc ||
                      'Откройте историю места, чтобы узнать больше об этой точке Челябинска.'}
                  </p>

                  <div className="mt-4 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setStoryMounted(true);
                        setStoryOpen(true);
                      }}
                      className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold text-primary-foreground shadow-sm transition-[opacity,transform] hover:opacity-92 active:scale-[0.98]"
                      style={{ backgroundColor: activeColor }}
                    >
                      <BookOpen className="size-3.5" aria-hidden="true" />
                      <span>Читать историю</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        addPlaceToCustomRoute(currentPlace);
                        selectPlace(null);
                        setRouteTab('builder');
                        setRouteOpen(true);
                      }}
                      title="Добавить в свой маршрут"
                      aria-label="Добавить точку в свой маршрут"
                      className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-border bg-background text-foreground transition-colors hover:border-foreground"
                    >
                      <RouteIcon className="size-4" aria-hidden="true" />
                    </button>

                    <motion.button
                      type="button"
                      whileTap={reduced ? undefined : { scale: 0.86 }}
                      onClick={() => handleFavoriteClick(currentPlace.id)}
                      aria-label={
                        favorites.includes(currentPlace.id) ? 'Убрать из избранного' : 'В избранное'
                      }
                      className={`relative grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border transition-colors ${
                        favorites.includes(currentPlace.id)
                          ? 'border-accent bg-accent/10 text-accent'
                          : 'border-border bg-background text-foreground hover:border-foreground'
                      }`}
                    >
                      {heartBurstId === currentPlace.id && !reduced && (
                        <motion.span
                          initial={{ scale: 0.5, opacity: 0.9 }}
                          animate={{ scale: 2.1, opacity: 0 }}
                          transition={{ duration: 0.45 }}
                          className="pointer-events-none absolute inset-0 rounded-full border-2 border-accent"
                        />
                      )}
                      <Heart
                        className={`size-4 ${favorites.includes(currentPlace.id) ? 'fill-current' : ''}`}
                        aria-hidden="true"
                      />
                    </motion.button>
                  </div>
                </div>
              </motion.article>
            )}
          </AnimatePresence>
        )}

        {/* 5. Native Route Drawer (Curated Routes + Interactive Custom Route Builder) */}
        <AnimatePresence>
          {routeOpen && (
            <motion.aside
              initial={reduced ? { opacity: 0 } : { opacity: 0, x: 28 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, x: 28 }}
              transition={{ duration: reduced ? 0 : 0.28, ease: [0.16, 1, 0.3, 1] }}
              aria-label="Панель маршрута на карте"
              className="fixed top-[96px] right-3 bottom-5 z-40 flex w-[min(404px,calc(100vw-24px))] flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-2xl [contain:layout_paint] sm:right-4 lg:bottom-20"
            >
              {/* Drawer Header & Mode Tabs */}
              <div className="shrink-0 border-b border-border p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-accent/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-accent uppercase">
                      <Sparkles className="size-3" aria-hidden="true" />
                      <span>
                        {routeTab === 'builder'
                          ? 'Конструктор маршрута'
                          : 'Нативный маршрут по улицам'}
                      </span>
                    </div>
                    <h3 className="mt-1.5 font-display text-2xl font-semibold text-foreground">
                      {routeTab === 'builder'
                        ? 'Свой маршрут'
                        : route?.title || 'Культурный маршрут'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRouteOpen(false)}
                    aria-label="Закрыть маршрут"
                    className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-border bg-background text-foreground hover:border-foreground"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Tab switcher: Curated vs Custom Builder */}
                <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-2xl bg-muted/70 p-1">
                  <button
                    type="button"
                    onClick={() => setRouteTab('curated')}
                    className={`min-h-[34px] cursor-pointer rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                      routeTab === 'curated'
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Готовые ({availableRoutes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRouteTab('builder')}
                    className={`min-h-[34px] cursor-pointer rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                      routeTab === 'builder'
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Свой маршрут {customStops.length > 0 ? `(${customStops.length})` : ''}
                  </button>
                </div>

                {/* Routing mode (Pedestrian / Auto) + live distance & time telemetry */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-full border border-border bg-background p-0.5">
                    <button
                      type="button"
                      onClick={() => setRoutingMode('pedestrian')}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        routingMode === 'pedestrian'
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Footprints className="size-3" aria-hidden="true" />
                      <span>Пешком</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoutingMode('auto')}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        routingMode === 'auto'
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Car className="size-3" aria-hidden="true" />
                      <span>На авто</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 font-mono text-[11px] text-foreground">
                    {routingBusy ? (
                      <span className="inline-flex items-center gap-1 text-accent">
                        <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                        <span>Строим…</span>
                      </span>
                    ) : routeResult && routeResult.distanceMeters > 0 ? (
                      <>
                        <span className="font-bold tabular-nums">
                          {formatDistanceRu(routeResult.distanceMeters)}
                        </span>
                        <span className="text-muted-foreground">·</span>
                        <span className="tabular-nums">
                          ~{formatDurationRu(routeResult.durationSeconds)}
                        </span>
                        <button
                          type="button"
                          onClick={() => fitActiveRoute()}
                          title="Вместить маршрут на карте"
                          aria-label="Вместить маршрут на карте"
                          className="grid size-7 cursor-pointer place-items-center rounded-full border border-border bg-background text-muted-foreground hover:border-foreground hover:text-foreground"
                        >
                          <Maximize2 className="size-3" aria-hidden="true" />
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>

              {routeTab === 'curated' ? (
                <>
                  {/* Route selector pills if multiple published routes exist */}
                  {availableRoutes.length > 1 && (
                    <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-border/70 px-4 py-2.5">
                      {availableRoutes.map((r) => {
                        const isSelected = route?.id === r.id || (route as CulturalRouteDto)?.slug === r.slug;
                        return (
                          <button
                            key={r.slug}
                            type="button"
                            onClick={() => setRoute(r)}
                            className={`shrink-0 cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                              isSelected
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-border bg-background text-foreground hover:border-foreground/50'
                            }`}
                          >
                            {r.title}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 border-b border-border/70 px-4 py-2.5">
                    {route?.audience && (
                      <span className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground">
                        {route.audience}
                      </span>
                    )}
                    {route?.duration && (
                      <span className="rounded-full border border-border bg-background px-3 py-1 font-mono text-xs font-medium text-foreground">
                        {route.duration}
                      </span>
                    )}
                    {route?.budget && (
                      <span className="rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-muted-foreground">
                        {route.budget}
                      </span>
                    )}
                  </div>

                  <div ref={routeScrollRef} className="relative flex-1 overflow-y-auto px-4 py-4">
                    <div className="relative pl-8">
                      <ScrollJourneyLine containerRef={routeScrollRef} accentColor={activeColor} />

                      <div className="flex flex-col gap-3">
                        {route?.stops.map((stop) => {
                          const directCoords = (stop as { coords?: LatLon | null }).coords;
                          const linkedPlace = stop.placeId
                            ? places.find((p) => p.id === stop.placeId)
                            : undefined;
                          const targetCoords = directCoords ?? linkedPlace?.coords ?? null;
                          return (
                            <button
                              key={stop.num}
                              type="button"
                              onClick={() => {
                                if (linkedPlace) {
                                  selectPlace(linkedPlace.id);
                                }
                                if (targetCoords) {
                                  mapInstance?.setCenter(targetCoords, 16, { duration: 380 });
                                }
                              }}
                              className="group relative flex w-full cursor-pointer flex-col rounded-2xl border border-border bg-background p-3.5 text-left transition-all hover:border-accent hover:shadow-xs"
                            >
                              <span
                                className="absolute top-3.5 -left-[33px] grid size-6 place-items-center rounded-full font-mono text-[11px] font-bold text-primary-foreground shadow-xs"
                                style={{ backgroundColor: activeColor }}
                              >
                                {stop.num}
                              </span>
                              <div className="text-sm font-bold text-foreground group-hover:text-accent">
                                {stop.title}
                              </div>
                              {stop.desc && (
                                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                  {stop.desc}
                                </p>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                /* Custom Native Route Builder Tab */
                <div className="flex flex-1 flex-col overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-background/60 px-4 py-2.5 text-xs text-muted-foreground">
                    <span>Кликайте по карте или по меткам, чтобы добавить точки.</span>
                    <div className="flex items-center gap-1.5">
                      {customStops.length >= 3 && (
                        <button
                          type="button"
                          onClick={optimizeCustomStops}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-accent/12 px-2.5 py-1 text-[11px] font-bold text-accent transition-colors hover:bg-accent/20"
                        >
                          <Sparkles className="size-3" aria-hidden="true" />
                          <span>Оптимизировать</span>
                        </button>
                      )}
                      {customStops.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setCustomStops([])}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                        >
                          <Trash2 className="size-3" aria-hidden="true" />
                          <span>Очистить</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto px-4 py-3">
                    {customStops.length === 0 ? (
                      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-background/60 px-4 py-7 text-center">
                        <RouteIcon className="mb-2 size-7 text-accent" aria-hidden="true" />
                        <div className="text-sm font-bold text-foreground">
                          Соберите свой маршрут
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                          Нажмите на любые точки на карте или выберите места ниже — маршрут
                          проложится по реальным улицам и тротуарам.
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {customStops.map((s, idx) => (
                          <div
                            key={s.key}
                            className="flex items-center gap-2.5 rounded-2xl border border-border bg-background p-2.5"
                          >
                            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent font-mono text-[11px] font-bold text-accent-foreground">
                              {idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                mapInstance?.setCenter(s.coords, 16, { duration: 320 })
                              }
                              className="min-w-0 flex-1 cursor-pointer text-left"
                            >
                              <div className="truncate text-xs font-bold text-foreground">
                                {s.title}
                              </div>
                              <div className="truncate text-[11px] text-muted-foreground">
                                {s.desc}
                              </div>
                            </button>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveCustomStop(s.key, -1)}
                                aria-label="Поднять точку выше"
                                className="grid size-7 cursor-pointer place-items-center rounded-lg border border-border bg-card text-foreground disabled:opacity-30"
                              >
                                <ArrowUp className="size-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === customStops.length - 1}
                                onClick={() => moveCustomStop(s.key, 1)}
                                aria-label="Опустить точку ниже"
                                className="grid size-7 cursor-pointer place-items-center rounded-lg border border-border bg-card text-foreground disabled:opacity-30"
                              >
                                <ArrowDown className="size-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeCustomStop(s.key)}
                                aria-label="Удалить точку"
                                className="grid size-7 cursor-pointer place-items-center rounded-lg border border-border bg-card text-accent hover:border-accent"
                              >
                                <Trash2 className="size-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Quick-add popular cultural places */}
                    {places.length > 0 && (
                      <div className="mt-4 border-t border-border/70 pt-3">
                        <div className="mb-2 font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                          Быстро добавить место
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {places.slice(0, 8).map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => addPlaceToCustomRoute(p)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors hover:border-accent hover:text-accent"
                            >
                              <Plus className="size-3" aria-hidden="true" />
                              <span className="max-w-[150px] truncate">
                                {p.shortTitle || p.title}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </motion.aside>
          )}
        </AnimatePresence>

        {/* 6. Desktop Bottom-Center Two-Era Switcher */}
        {isDesktop && (
          <div className="pointer-events-none fixed inset-x-0 bottom-5 z-30 flex justify-center px-4">
            <EraTimelineScrubber currentLayer={currentLayer} onSelectLayer={setLayer} />
          </div>
        )}

        {/* 7. Mobile & Tablet Swipeable Bottom Sheet (< 1024px) */}
        {!isDesktop && (
          <div className="pointer-events-none fixed inset-x-2.5 bottom-[max(12px,env(safe-area-inset-bottom))] z-30 sm:inset-x-4">
            <motion.section
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={0.18}
              onDragEnd={(_, info) => {
                if (info.offset.y < -36) {
                  setSheetMode(currentPlace ? 'detail' : 'list');
                } else if (info.offset.y > 36) {
                  setSheetMode('collapsed');
                }
              }}
              aria-label="Мобильная панель мест на карте"
              className="pointer-events-auto flex flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-[0_18px_46px_-14px_rgba(28,26,23,0.3)] [contain:layout_paint]"
            >
              <div className="flex flex-col items-center px-3 pt-2 pb-2.5">
                <span aria-hidden="true" className="mb-2 h-1 w-10 rounded-full bg-border" />
                <div className="flex w-full items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSheetMode((m) =>
                        m === 'collapsed' ? (currentPlace ? 'detail' : 'list') : 'collapsed',
                      )
                    }
                    className="flex min-h-[44px] min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                  >
                    <span
                      className="grid size-9 shrink-0 place-items-center rounded-full text-primary-foreground"
                      style={{ backgroundColor: activeColor }}
                    >
                      {sheetMode === 'detail' && currentPlace ? (
                        <MapPin className="size-4" />
                      ) : (
                        <List className="size-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-foreground">
                        {currentPlace && sheetMode !== 'list'
                          ? currentPlace.shortTitle || currentPlace.title
                          : `Места на карте · ${displayedPlaces.length}`}
                      </div>
                      <div className="truncate font-mono text-[10px] text-muted-foreground">
                        {isHistory ? 'Что было раньше' : 'Сегодня · 2027'}
                      </div>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setLayer(isHistory ? 'today' : 'history', {
                          x: rect.left + rect.width / 2,
                          y: rect.top + rect.height / 2,
                        });
                      }}
                      aria-label="Переключить эпоху"
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1.5 font-mono text-[11px] font-bold text-foreground"
                    >
                      <Clock className="size-3.5 text-accent" />
                      <span>{isHistory ? 'Сегодня' : 'Архив'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openPlaceModal(null)}
                      aria-label="Добавить метку"
                      className="grid size-11 cursor-pointer place-items-center rounded-full border border-border bg-background text-foreground"
                    >
                      <MapPinPlus className="size-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setSheetMode((m) =>
                          m === 'collapsed' ? (currentPlace ? 'detail' : 'list') : 'collapsed',
                        )
                      }
                      aria-label={sheetMode === 'collapsed' ? 'Развернуть панель' : 'Свернуть панель'}
                      className="grid size-11 cursor-pointer place-items-center rounded-full bg-primary text-primary-foreground"
                    >
                      {sheetMode === 'collapsed' ? (
                        <ChevronUp className="size-4" />
                      ) : (
                        <ChevronDown className="size-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <AnimatePresence initial={false}>
                {sheetMode !== 'collapsed' && (
                  <motion.div
                    key={sheetMode}
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: reduced ? 0 : 0.24 }}
                    className="max-h-[62dvh] overflow-y-auto border-t border-border/80 px-3.5 pt-3 pb-4"
                  >
                    {sheetMode === 'detail' && currentPlace ? (
                      <div className="flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSheetMode('list')}
                            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
                          >
                            <ChevronLeft className="size-4" />
                            <span>Все места</span>
                          </button>

                          <span
                            className={`rounded-full px-2.5 py-1 font-mono text-xs font-semibold ${
                              isHistory ? 'bg-accent/12 text-accent' : 'bg-muted text-foreground'
                            }`}
                          >
                            {layerData?.badge || (isHistory ? 'Что было раньше' : 'Сегодня · 2027')}
                          </span>
                        </div>

                        {hasAnyImg && activeImgSrc && (
                          <div className="aspect-[16/9] overflow-hidden rounded-2xl border border-border bg-muted">
                            <img
                              key={`mob-${currentPlace.id}-${currentLayer}`}
                              src={activeImgSrc}
                              alt={`${currentPlace.title} — ${isHistory ? 'архив' : 'сегодня'}`}
                              decoding="async"
                              style={
                                useSyntheticSepia
                                  ? { filter: 'sepia(0.88) contrast(1.06) brightness(0.92)' }
                                  : undefined
                              }
                              className="size-full object-cover"
                            />
                          </div>
                        )}

                        <div>
                          <h2 className="font-display text-2xl leading-tight font-semibold text-foreground">
                            {currentPlace.title}
                          </h2>
                          <div className="mt-1 font-mono text-[11px] text-muted-foreground">
                            {currentPlace.address}
                          </div>
                          <p className="mt-2 text-xs leading-relaxed text-foreground/85">
                            {layerData?.desc || ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setStoryMounted(true);
                              setStoryOpen(true);
                            }}
                            className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-bold text-primary-foreground"
                            style={{ backgroundColor: activeColor }}
                          >
                            <BookOpen className="size-3.5" />
                            <span>Читать историю</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleFavoriteClick(currentPlace.id)}
                            aria-label="Избранное"
                            className={`grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border ${
                              favorites.includes(currentPlace.id)
                                ? 'border-accent bg-accent/10 text-accent'
                                : 'border-border bg-background text-foreground'
                            }`}
                          >
                            <Heart
                              className={`size-4 ${favorites.includes(currentPlace.id) ? 'fill-current' : ''}`}
                            />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3">
                        <EraTimelineScrubber
                          currentLayer={currentLayer}
                          onSelectLayer={setLayer}
                          compact
                        />

                        <div className="relative">
                          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                          <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Поиск по местам..."
                            className="min-h-[44px] w-full rounded-xl border border-border bg-background py-2 pr-3 pl-9 text-base text-foreground sm:text-sm"
                          />
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {MAP_FILTERS.map((f) => (
                            <button
                              key={f.value}
                              type="button"
                              onClick={() => setFilter(f.value)}
                              className={`min-h-[38px] cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold ${
                                activeFilter === f.value
                                  ? 'border-primary bg-primary text-primary-foreground'
                                  : 'border-border bg-background text-foreground'
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>

                        <div className="flex flex-col gap-1.5">
                          {displayedPlaces.map((place) => (
                            <button
                              key={place.id}
                              type="button"
                              onClick={() => {
                                handleSelectPlace(place);
                                setSheetMode('detail');
                              }}
                              className="flex min-h-[52px] w-full cursor-pointer items-center gap-3 rounded-2xl border border-border/70 bg-background p-2.5 text-left"
                            >
                              <img
                                src={getMarkerIcon(place.category)}
                                alt=""
                                width={32}
                                height={32}
                                decoding="async"
                                className="size-8 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-xs font-bold text-foreground">
                                  {place.shortTitle || place.title}
                                </div>
                                <div className="truncate text-[11px] text-muted-foreground">
                                  {place.address}
                                </div>
                              </div>
                              <Layers className="size-3.5 shrink-0 text-muted-foreground" />
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSheetMode('collapsed');
                              setRouteTab('curated');
                              setRouteOpen(true);
                            }}
                            className="inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-primary px-3 py-2.5 text-xs font-bold text-primary-foreground"
                          >
                            <RouteIcon className="size-4" />
                            <span>Маршруты</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSheetMode('collapsed');
                              setRouteTab('builder');
                              setRouteOpen(true);
                            }}
                            className="inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-border bg-background px-3 py-2.5 text-xs font-bold text-foreground"
                          >
                            <Sparkles className="size-4 text-accent" />
                            <span>Свой маршрут</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.section>
          </div>
        )}

        {/* 8. Lazy-loaded StoryDrawer */}
        {storyMounted && (
          <Suspense fallback={null}>
            <StoryDrawer
              place={currentPlace}
              open={storyOpen}
              onClose={() => setStoryOpen(false)}
            />
          </Suspense>
        )}
      </main>
    </MotionConfig>
  );
}
