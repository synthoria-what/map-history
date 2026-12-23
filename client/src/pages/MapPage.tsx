import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Map, ObjectManager, Placemark, Polyline, YMaps, ZoomControl } from '@pbe/react-yandex-maps';
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  Car,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Clock,
  Compass,
  Crosshair,
  Footprints,
  Heart,
  HelpCircle,
  Layers,
  List,
  Loader2,
  MapPin,
  MapPinPlus,
  Maximize2,
  Navigation,
  PanelLeftOpen,
  Route as RouteIcon,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '@/context';
import type { LayerKey, Place, Route as CulturalRoute } from '@/types';
import { api, STATIC_ROUTES, type CulturalRouteDto } from '@/api';
import { LocalStorage, showToast } from '@/utils';
import { getMarkerIcon, MAP_FILTERS } from '@/lib/markers';
import {
  buildNativeRoute,
  computeBounds,
  formatDistanceRu,
  formatDurationRu,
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
import { MapGuideModal } from '@/components/MapGuideModal';

const StoryDrawer = lazy(() =>
  import('@/components/StoryDrawer').then((m) => ({ default: m.StoryDrawer })),
);

type SheetMode = 'collapsed' | 'list' | 'detail';

const MAP_GUIDE_KEY = 'map_guide_seen_v1';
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
  showCuratedRoute: boolean;
  curatedPolylineCoords: LatLon[];
  curatedIsNative: boolean;
  curatedStops: RouteMarkerItem[];
  userLocation: LatLon | null;
  navTarget: { title: string; coords: LatLon } | null;
  navPolylineCoords: LatLon[];
  navIsNative: boolean;
  activeColor: string;
  onMapRef: (map: YMapsMapInstance | null) => void;
  onYmapsLoad: (ymapsApi: YMapsApi) => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onOmRef: (om: any) => void;
  onUserLocationDragEnd?: (coords: LatLon) => void;
}

const YandexMapCanvas = memo(function YandexMapCanvas({
  features,
  showCuratedRoute,
  curatedPolylineCoords,
  curatedIsNative,
  curatedStops,
  userLocation,
  navTarget,
  navPolylineCoords,
  navIsNative,
  activeColor,
  onMapRef,
  onYmapsLoad,
  onOmRef,
  onUserLocationDragEnd,
}: YandexMapCanvasProps) {
  const curatedPolylineOptions = useMemo(
    () => ({
      strokeColor: activeColor,
      strokeWidth: curatedIsNative ? 5 : 3,
      strokeOpacity: curatedIsNative ? 0.92 : 0.72,
      strokeStyle: curatedIsNative ? 'solid' : 'shortdash',
    }),
    [activeColor, curatedIsNative],
  );

  const navPolylineOptions = useMemo(
    () => ({
      strokeColor: '#b3261e',
      strokeWidth: navIsNative ? 5 : 3,
      strokeOpacity: navIsNative ? 0.94 : 0.78,
      strokeStyle: navIsNative ? 'solid' : 'shortdash',
    }),
    [navIsNative],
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

          {/* Curated route line & stop markers */}
          {showCuratedRoute && curatedPolylineCoords.length >= 2 && (
            <Polyline geometry={curatedPolylineCoords} options={curatedPolylineOptions} />
          )}

          {showCuratedRoute &&
            curatedStops.map((stop) => (
              <Placemark
                key={stop.key}
                geometry={stop.coords}
                properties={{
                  iconContent: String(stop.num),
                  hintContent: `${stop.num}. ${stop.title}`,
                }}
                options={{
                  preset: 'islands#darkGreenCircleIcon',
                }}
              />
            ))}

          {/* Route from user's location to selected place */}
          {navTarget && userLocation && navPolylineCoords.length >= 2 && (
            <Polyline geometry={navPolylineCoords} options={navPolylineOptions} />
          )}

          {navTarget && userLocation && (
            <Placemark
              geometry={userLocation}
              properties={{
                iconCaption: 'Вы здесь',
                hintContent: 'Ваше местоположение (можно перетащить)',
              }}
              options={{
                draggable: true,
                preset: 'islands#blueCircleDotIconWithCaption',
              }}
              onDragEnd={(e: unknown) => {
                const target = (e as YMapsEvent).get('target') as {
                  geometry?: { getCoordinates?: () => LatLon };
                };
                const coords = target?.geometry?.getCoordinates?.();
                if (coords && onUserLocationDragEnd) onUserLocationDragEnd(coords);
              }}
            />
          )}

          {navTarget && userLocation && (
            <Placemark
              geometry={navTarget.coords}
              properties={{
                iconCaption: navTarget.title,
                hintContent: `Пункт назначения: ${navTarget.title}`,
              }}
              options={{
                preset: 'islands#redDotIconWithCaption',
              }}
            />
          )}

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

  // Map Guide (shown automatically on first visit, reopenable via button in places panel)
  const [guideOpen, setGuideOpen] = useState(() => !LocalStorage.get<boolean>(MAP_GUIDE_KEY, false));
  const closeGuide = useCallback(() => {
    LocalStorage.set(MAP_GUIDE_KEY, true);
    setGuideOpen(false);
  }, []);

  // Curated routes state
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [routeOpen, setRouteOpen] = useState(false);
  const [availableRoutes, setAvailableRoutes] = useState<CulturalRouteDto[]>([]);
  const [route, setRoute] = useState<CulturalRoute | CulturalRouteDto | null>(null);
  const [routingMode, setRoutingMode] = useState<RoutingMode>('pedestrian');
  const [routeResult, setRouteResult] = useState<NativeRouteResult | null>(null);
  const [routingBusy, setRoutingBusy] = useState(false);

  // User-location -> Place navigation state
  const [userLocation, setUserLocation] = useState<LatLon | null>(null);
  const [locatingUser, setLocatingUser] = useState(false);
  const [navTargetPlace, setNavTargetPlace] = useState<Place | null>(null);
  const [navMode, setNavMode] = useState<RoutingMode>('pedestrian');
  const [navRouteResult, setNavRouteResult] = useState<NativeRouteResult | null>(null);
  const [navRoutingBusy, setNavRoutingBusy] = useState(false);
  const [pickingStartOnMap, setPickingStartOnMap] = useState(false);

  const [storyOpen, setStoryOpen] = useState(false);
  const [storyMounted, setStoryMounted] = useState(false);
  const [sheetMode, setSheetMode] = useState<SheetMode>('collapsed');

  const routeScrollRef = useRef<HTMLDivElement>(null);
  const requestedSlugRef = useRef<string | null>(null);

  const currentPlace = useMemo(
    () => places.find((p) => p.id === currentPlaceId) ?? null,
    [places, currentPlaceId],
  );

  const isHistory = currentLayer === 'history';
  const activeColor = isHistory ? '#b3261e' : '#1c1a17';

  // Load all published curated routes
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

  // Build route from user's geolocation to target place (with click-on-map fallback if GPS blocked)
  const startRouteFromMyLocation = useCallback(
    (target: Place, forceRefreshGps = false) => {
      setRouteOpen(false);
      setNavTargetPlace(target);
      selectPlace(target.id);
      setPickingStartOnMap(false);

      if (userLocation && !forceRefreshGps) {
        return;
      }

      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setPickingStartOnMap(true);
        showToast('Геолокация недоступна — кликните на карте, откуда построить маршрут', 4500);
        return;
      }

      setLocatingUser(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLocatingUser(false);
          const coords: LatLon = [pos.coords.latitude, pos.coords.longitude];
          setUserLocation(coords);
          setPickingStartOnMap(false);
        },
        (err) => {
          setLocatingUser(false);
          setPickingStartOnMap(true);
          const reason =
            err.code === err.PERMISSION_DENIED
              ? 'Доступ к геолокации запрещён'
              : 'Не удалось определить геопозицию';
          showToast(`${reason} — кликните по карте, чтобы указать точку старта`, 5000);
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
      );
    },
    [userLocation, selectPlace],
  );

  const clearUserNavigation = useCallback(() => {
    setNavTargetPlace(null);
    setNavRouteResult(null);
    setPickingStartOnMap(false);
    setLocatingUser(false);
  }, []);

  // Handle router state & URL query params (?route=<slug> or ?place=<id>&routeFromMe=1)
  const handledQueryRef = useRef<string>('');
  useEffect(() => {
    const state = location.state as { openRoute?: boolean; routeSlug?: string } | null;
    const params = new URLSearchParams(location.search);
    const querySlug = params.get('route');
    const queryPlace = params.get('place');
    const routeFromMe = params.get('routeFromMe') === '1';

    const targetSlug = state?.routeSlug || querySlug;
    if (state?.openRoute || targetSlug) {
      clearUserNavigation();
      selectPlace(null);
      setRouteOpen(true);
      if (targetSlug) {
        requestedSlugRef.current = targetSlug;
        void api.culturalRoutes.getById(targetSlug).then((res) => {
          if (res.ok && requestedSlugRef.current === targetSlug) {
            setRoute(res.data);
          }
        });
      }
      return;
    }

    if (queryPlace && places.length > 0) {
      const signature = `${queryPlace}:${routeFromMe}`;
      if (handledQueryRef.current === signature) return;
      const found = places.find((p) => p.id === queryPlace);
      if (found) {
        handledQueryRef.current = signature;
        setRouteOpen(false);
        selectPlace(found.id);
        mapInstance?.setCenter(found.coords, 16, { duration: 360 });
        if (routeFromMe) {
          startRouteFromMyLocation(found);
        }
      }
    }
  }, [
    location.state,
    location.search,
    selectPlace,
    places,
    mapInstance,
    startRouteFromMyLocation,
    clearUserNavigation,
  ]);

  useEffect(() => {
    if (currentPlaceId) {
      setSheetMode('detail');
    }
  }, [currentPlaceId]);

  useEffect(() => {
    if (routeOpen && !route && availableRoutes.length > 0) {
      const target =
        (requestedSlugRef.current
          ? availableRoutes.find((r) => r.slug === requestedSlugRef.current)
          : undefined) ?? availableRoutes[0];
      setRoute(target);
    }
  }, [routeOpen, route, availableRoutes]);

  // Resolve curated route stops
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

  const curatedStopCoords = useMemo<LatLon[]>(
    () => curatedStopMarkers.map((s) => s.coords),
    [curatedStopMarkers],
  );

  const curatedStopsKey = useMemo(
    () => curatedStopCoords.map((c) => `${c[0].toFixed(5)},${c[1].toFixed(5)}`).join('|'),
    [curatedStopCoords],
  );

  const fitCoordsOnMap = useCallback(
    (pts: LatLon[]) => {
      if (!mapInstance || pts.length < 2) return;
      const bounds = computeBounds(pts);
      if (bounds) {
        mapInstance.setBounds(bounds, { checkZoomRange: true, zoomMargin: 72, duration: 360 });
      }
    },
    [mapInstance],
  );

  // Build / refresh curated street-following route
  const curatedAbortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    curatedAbortRef.current?.abort();
    if (!routeOpen || curatedStopCoords.length < 2) {
      setRouteResult(null);
      setRoutingBusy(false);
      return;
    }

    const controller = new AbortController();
    curatedAbortRef.current = controller;
    setRoutingBusy(true);

    void buildNativeRoute({
      points: curatedStopCoords,
      mode: routingMode,
      ymapsApi,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setRouteResult(res);
        fitCoordsOnMap(res.coordinates.length >= 2 ? res.coordinates : curatedStopCoords);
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
  }, [curatedStopsKey, routeOpen, routingMode, ymapsApi]);

  // Build / refresh user-location -> selected place street-following route
  const navAbortRef = useRef<AbortController | null>(null);
  const navKey =
    userLocation && navTargetPlace
      ? `${userLocation[0].toFixed(5)},${userLocation[1].toFixed(5)}->${navTargetPlace.coords[0].toFixed(5)},${navTargetPlace.coords[1].toFixed(5)}`
      : '';

  useEffect(() => {
    navAbortRef.current?.abort();
    if (!userLocation || !navTargetPlace) {
      setNavRouteResult(null);
      setNavRoutingBusy(false);
      return;
    }

    const controller = new AbortController();
    navAbortRef.current = controller;
    setNavRoutingBusy(true);

    const endpoints: LatLon[] = [userLocation, navTargetPlace.coords];
    void buildNativeRoute({
      points: endpoints,
      mode: navMode,
      ymapsApi,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setNavRouteResult(res);
        fitCoordsOnMap(res.coordinates.length >= 2 ? res.coordinates : endpoints);
      })
      .catch(() => {
        // Ignore AbortError
      })
      .finally(() => {
        if (!controller.signal.aborted) setNavRoutingBusy(false);
      });

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navKey, navMode, ymapsApi]);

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

  // Map click: sets manual start point when pickingStartOnMap is active; otherwise opens PlaceModal
  useEffect(() => {
    if (!mapInstance) return;
    const handler = (e: YMapsEvent) => {
      const coords = e.get('coords') as LatLon | undefined;
      if (!coords) return;

      if (pickingStartOnMap && navTargetPlace) {
        setUserLocation(coords);
        setPickingStartOnMap(false);
        showToast('Точка старта выбрана — строим маршрут');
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
  }, [mapInstance, user, openPlaceModal, pickingStartOnMap, navTargetPlace]);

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
      setRouteOpen(false);
      selectPlace(place.id);
      mapInstance?.setCenter(place.coords, 16, { duration: 360 });
    };
    objectManager.objects.events.add('click', handleClick);
    return () => {
      objectManager.objects.events.remove('click', handleClick);
    };
  }, [objectManager, places, selectPlace, mapInstance]);

  const curatedIsNative =
    routeResult !== null && routeResult.source !== 'direct' && routeResult.coordinates.length >= 2;
  const curatedPolylineCoords = useMemo<LatLon[]>(() => {
    if (!routeOpen) return [];
    if (routeResult && routeResult.coordinates.length >= 2) return routeResult.coordinates;
    return curatedStopCoords;
  }, [routeOpen, routeResult, curatedStopCoords]);

  const navIsNative =
    navRouteResult !== null &&
    navRouteResult.source !== 'direct' &&
    navRouteResult.coordinates.length >= 2;
  const navPolylineCoords = useMemo<LatLon[]>(() => {
    if (!navTargetPlace || !userLocation) return [];
    if (navRouteResult && navRouteResult.coordinates.length >= 2) return navRouteResult.coordinates;
    return [userLocation, navTargetPlace.coords];
  }, [navTargetPlace, userLocation, navRouteResult]);

  const navTargetProp = useMemo(
    () =>
      navTargetPlace
        ? { title: navTargetPlace.shortTitle || navTargetPlace.title, coords: navTargetPlace.coords }
        : null,
    [navTargetPlace],
  );

  const handleSelectPlace = useCallback(
    (place: Place) => {
      setRouteOpen(false);
      selectPlace(place.id);
      mapInstance?.setCenter(place.coords, 16, { duration: 380 });
    },
    [mapInstance, selectPlace],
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
  const isNavigatingToCurrent = Boolean(
    navTargetPlace && currentPlace && navTargetPlace.id === currentPlace.id,
  );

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
          showCuratedRoute={routeOpen}
          curatedPolylineCoords={curatedPolylineCoords}
          curatedIsNative={curatedIsNative}
          curatedStops={curatedStopMarkers}
          userLocation={userLocation}
          navTarget={navTargetProp}
          navPolylineCoords={navPolylineCoords}
          navIsNative={navIsNative}
          activeColor={activeColor}
          onMapRef={handleMapRef}
          onYmapsLoad={handleYmapsLoad}
          onOmRef={handleOmRef}
          onUserLocationDragEnd={setUserLocation}
        />

        {/* Picking manual start point banner */}
        {pickingStartOnMap && navTargetPlace && (
          <div className="pointer-events-none fixed top-[94px] inset-x-0 z-40 flex justify-center px-4">
            <div className="pointer-events-auto flex items-center gap-3 rounded-full border border-accent/40 bg-card px-4 py-2 text-xs font-semibold text-foreground shadow-lg">
              <Crosshair className="size-4 text-accent" aria-hidden="true" />
              <span>Кликните на карте, откуда проложить маршрут до «{navTargetPlace.shortTitle || navTargetPlace.title}»</span>
              <button
                type="button"
                onClick={() => setPickingStartOnMap(false)}
                className="cursor-pointer rounded-full border border-border px-2.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
              >
                Отмена
              </button>
            </div>
          </div>
        )}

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

                  {/* Places count + Guide reopen button */}
                  <div className="flex items-center justify-between gap-2 px-4 py-1.5">
                    <span className="truncate font-mono text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase tabular-nums">
                      Точки на карте · {displayedPlaces.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setGuideOpen(true)}
                      title="Открыть инструкцию по карте"
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-semibold text-foreground transition-colors hover:border-accent hover:text-accent"
                    >
                      <HelpCircle className="size-3 text-accent" aria-hidden="true" />
                      <span>Инструкция</span>
                    </button>
                  </div>

                  <div className="relative flex-1 overflow-hidden">
                    <div className="flex h-full flex-col gap-1.5 overflow-y-auto px-3 pt-1 pb-10">
                      {displayedPlaces.length === 0 ? (
                        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-background/60 px-4 py-8 text-center">
                          <Compass className="mb-2 size-6 text-muted-foreground" />
                          <div className="text-sm font-semibold text-foreground">
                            Ничего не найдено
                          </div>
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
                                className="mt-0.5 size-8 shrink-0"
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
                            </button>
                          );
                        })
                      )}
                    </div>
                    <GradualBlur position="bottom" height="2.75rem" strength={1.2} />
                  </div>

                  {/* Curated Route Teaser */}
                  <div className="shrink-0 border-t border-border/80 bg-primary p-4 text-primary-foreground">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-white/90 uppercase">
                        <RouteIcon className="size-3" aria-hidden="true" />
                        {availableRoutes.length > 1
                          ? `Готовые маршруты · ${availableRoutes.length}`
                          : 'Готовый маршрут'}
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
                    <button
                      type="button"
                      onClick={() => {
                        clearUserNavigation();
                        selectPlace(null);
                        if (featuredRoute) setRoute(featuredRoute);
                        setRouteOpen(true);
                      }}
                      className="mt-3 inline-flex min-h-[40px] w-full cursor-pointer items-center justify-between rounded-full bg-white/14 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/24"
                    >
                      <span>Открыть готовый маршрут</span>
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </motion.aside>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* 4. Desktop Right Floating Landmark Card (static — no jarring card bounce animation) */}
        {isDesktop && currentPlace && !routeOpen && (
          <article
            aria-label={currentPlace.title}
            className="fixed top-[96px] right-4 z-30 flex max-h-[calc(100dvh-176px)] w-[348px] flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-[0_22px_54px_-16px_rgba(28,26,23,0.26)] [contain:layout_paint] xl:w-[384px]"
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
                onClick={() => {
                  selectPlace(null);
                  if (isNavigatingToCurrent) clearUserNavigation();
                }}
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

              {/* Active Navigation Telemetry Block (Route from User Location) */}
              {isNavigatingToCurrent && (
                <div className="mt-3.5 rounded-2xl border border-accent/35 bg-background p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-wider text-accent uppercase">
                      <Navigation className="size-3" aria-hidden="true" />
                      <span>Маршрут от вас</span>
                    </span>
                    <button
                      type="button"
                      onClick={clearUserNavigation}
                      className="cursor-pointer text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                    >
                      Сбросить
                    </button>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex rounded-full border border-border bg-card p-0.5">
                      <button
                        type="button"
                        onClick={() => setNavMode('pedestrian')}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${
                          navMode === 'pedestrian'
                            ? 'bg-primary text-primary-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <Footprints className="size-3" aria-hidden="true" />
                        <span>Пешком</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setNavMode('auto')}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${
                          navMode === 'auto'
                            ? 'bg-primary text-primary-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <Car className="size-3" aria-hidden="true" />
                        <span>На авто</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 font-mono text-xs text-foreground">
                      {locatingUser || navRoutingBusy ? (
                        <span className="inline-flex items-center gap-1 text-accent">
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                          <span>{locatingUser ? 'Ищем вас…' : 'Строим…'}</span>
                        </span>
                      ) : navRouteResult && navRouteResult.distanceMeters > 0 ? (
                        <>
                          <span className="font-bold tabular-nums">
                            {formatDistanceRu(navRouteResult.distanceMeters)}
                          </span>
                          <span className="text-muted-foreground">·</span>
                          <span className="tabular-nums">
                            ~{formatDurationRu(navRouteResult.durationSeconds)}
                          </span>
                        </>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">Укажите старт</span>
                      )}
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {userLocation && (
                      <button
                        type="button"
                        onClick={() =>
                          fitCoordsOnMap(
                            navRouteResult && navRouteResult.coordinates.length >= 2
                              ? navRouteResult.coordinates
                              : [userLocation, currentPlace.coords],
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-foreground hover:border-foreground"
                      >
                        <Maximize2 className="size-3" aria-hidden="true" />
                        <span>Весь путь</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startRouteFromMyLocation(currentPlace, true)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-foreground hover:border-foreground"
                    >
                      <Crosshair className="size-3" aria-hidden="true" />
                      <span>Обновить GPS</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickingStartOnMap(true)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-foreground hover:border-foreground"
                    >
                      <MapPin className="size-3" aria-hidden="true" />
                      <span>Старт на карте</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="mt-4 flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStoryMounted(true);
                      setStoryOpen(true);
                    }}
                    className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold text-primary-foreground shadow-sm transition-opacity hover:opacity-92"
                    style={{ backgroundColor: activeColor }}
                  >
                    <BookOpen className="size-3.5" aria-hidden="true" />
                    <span>Читать историю</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleFavorite(currentPlace.id)}
                    aria-label={
                      favorites.includes(currentPlace.id) ? 'Убрать из избранного' : 'В избранное'
                    }
                    className={`grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border transition-colors ${
                      favorites.includes(currentPlace.id)
                        ? 'border-accent bg-accent/10 text-accent'
                        : 'border-border bg-background text-foreground hover:border-foreground'
                    }`}
                  >
                    <Heart
                      className={`size-4 ${favorites.includes(currentPlace.id) ? 'fill-current' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={locatingUser}
                  onClick={() => startRouteFromMyLocation(currentPlace)}
                  className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-accent/40 bg-accent/8 px-4 py-2 text-xs font-bold text-accent transition-colors hover:bg-accent/15 disabled:opacity-60"
                >
                  {locatingUser ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Navigation className="size-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {locatingUser
                      ? 'Определяем ваше местоположение…'
                      : isNavigatingToCurrent
                        ? 'Перестроить маршрут от меня'
                        : 'Построить маршрут от меня'}
                  </span>
                </button>
              </div>
            </div>
          </article>
        )}

        {/* 5. Curated Route Drawer (ready-made routes only) */}
        <AnimatePresence>
          {routeOpen && (
            <motion.aside
              initial={reduced ? { opacity: 0 } : { opacity: 0, x: 28 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, x: 28 }}
              transition={{ duration: reduced ? 0 : 0.24, ease: [0.16, 1, 0.3, 1] }}
              aria-label="Готовый культурный маршрут"
              className="fixed top-[96px] right-3 bottom-5 z-40 flex w-[min(404px,calc(100vw-24px))] flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-2xl [contain:layout_paint] sm:right-4 lg:bottom-20"
            >
              <div className="shrink-0 border-b border-border p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-accent/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-accent uppercase">
                      <Sparkles className="size-3" aria-hidden="true" />
                      <span>Готовый маршрут по улицам</span>
                    </div>
                    <h3 className="mt-1.5 font-display text-2xl font-semibold text-foreground">
                      {route?.title || 'Культурный маршрут'}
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

                {/* Routing mode (Pedestrian / Auto) + live distance & duration */}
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
                          onClick={() =>
                            fitCoordsOnMap(
                              routeResult.coordinates.length >= 2
                                ? routeResult.coordinates
                                : curatedStopCoords,
                            )
                          }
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

              {/* Route selector pills if multiple published routes exist */}
              {availableRoutes.length > 1 && (
                <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-border/70 px-4 py-2.5">
                  {availableRoutes.map((r) => {
                    const isSelected =
                      route?.id === r.id || (route as CulturalRouteDto)?.slug === r.slug;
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

              {sheetMode !== 'collapsed' && (
                <div className="max-h-[62dvh] overflow-y-auto border-t border-border/80 px-3.5 pt-3 pb-4">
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

                      {isNavigatingToCurrent && navRouteResult && navRouteResult.distanceMeters > 0 && (
                        <div className="flex items-center justify-between rounded-2xl border border-accent/35 bg-background px-3 py-2 text-xs">
                          <span className="font-mono font-bold text-foreground">
                            {formatDistanceRu(navRouteResult.distanceMeters)} · ~
                            {formatDurationRu(navRouteResult.durationSeconds)}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setNavMode((m) => (m === 'pedestrian' ? 'auto' : 'pedestrian'))
                              }
                              className="cursor-pointer rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-semibold"
                            >
                              {navMode === 'pedestrian' ? 'Пешком' : 'На авто'}
                            </button>
                            <button
                              type="button"
                              onClick={clearUserNavigation}
                              className="cursor-pointer text-[11px] text-muted-foreground"
                            >
                              Сброс
                            </button>
                          </div>
                        </div>
                      )}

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
                          onClick={() => toggleFavorite(currentPlace.id)}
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

                      <button
                        type="button"
                        disabled={locatingUser}
                        onClick={() => startRouteFromMyLocation(currentPlace)}
                        className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-accent/40 bg-accent/8 px-4 py-2 text-xs font-bold text-accent"
                      >
                        <Navigation className="size-3.5" />
                        <span>
                          {locatingUser ? 'Ищем ваше местоположение…' : 'Построить маршрут от меня'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      <EraTimelineScrubber
                        currentLayer={currentLayer}
                        onSelectLayer={setLayer}
                        compact
                      />

                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                          <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Поиск по местам..."
                            className="min-h-[44px] w-full rounded-xl border border-border bg-background py-2 pr-3 pl-9 text-base text-foreground sm:text-sm"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setGuideOpen(true)}
                          aria-label="Инструкция по карте"
                          className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground"
                        >
                          <HelpCircle className="size-4 text-accent" />
                          <span>Инструкция</span>
                        </button>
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

                      <button
                        type="button"
                        onClick={() => {
                          clearUserNavigation();
                          setSheetMode('collapsed');
                          if (featuredRoute) setRoute(featuredRoute);
                          setRouteOpen(true);
                        }}
                        className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-between rounded-2xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground"
                      >
                        <span className="flex items-center gap-2">
                          <RouteIcon className="size-4" />
                          <span>Готовые маршруты ({availableRoutes.length})</span>
                        </span>
                        <ArrowRight className="size-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </motion.section>
          </div>
        )}

        {/* 8. First-visit & reopenable Map Guide Modal */}
        <MapGuideModal open={guideOpen} onClose={closeGuide} />

        {/* 9. Lazy-loaded StoryDrawer (instant crisp open, zero gimmicky animation) */}
        {storyMounted && (
          <Suspense fallback={null}>
            <StoryDrawer
              place={currentPlace}
              open={storyOpen}
              onClose={() => setStoryOpen(false)}
              onRouteFromMe={(place) => startRouteFromMyLocation(place)}
            />
          </Suspense>
        )}
      </main>
    </MotionConfig>
  );
}
