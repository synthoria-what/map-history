import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Create,
  Datagrid,
  Edit,
  FunctionField,
  List,
  Loading,
  SelectInput,
  TextField,
  TextInput,
  useNotify,
  useRecordContext,
  useRedirect,
} from 'react-admin';
import { Box, Chip } from '@mui/material';
import { AdminEmpty } from '../components/AdminEmpty';
import { Map, Placemark, Polyline, YMaps, ZoomControl } from '@pbe/react-yandex-maps';
import {
  ArrowDown,
  ArrowUp,
  Car,
  Crosshair,
  Footprints,
  Maximize2,
  Route as RouteIcon,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api, type CulturalRouteDto } from '../../api';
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
} from '../../lib/routing';

const YMAPS_QUERY = {
  apikey: import.meta.env.VITE_YANDEX_API_KEY || '',
  lang: 'ru_RU' as const,
};
const MAP_MODULES = ['multiRouter.MultiRoute', 'control.ZoomControl'];
const INITIAL_CENTER: LatLon = [55.1644, 61.4065];

const AUDIENCE_PRESETS = [
  'Семья с детьми',
  'Для двоих',
  'Для старшего поколения',
  'Для себя',
];

const STATUS_CHOICES = [
  { id: 'published', name: 'Опубликовано' },
  { id: 'draft', name: 'Черновик' },
];

const statusNames: Record<string, string> = {
  draft: 'Черновик',
  published: 'Опубликовано',
};

const SOURCE_LABELS: Record<NativeRouteResult['source'], string> = {
  yandex: 'Яндекс.Маршрутизатор',
  osrm: 'Нативный уличный маршрут',
  direct: 'Прямая линия (офлайн)',
};

// ---------- stop draft ----------

interface StopDraft {
  key: string;
  title: string;
  desc: string;
  placeId: string | null;
  placeLabel: string;
  coords: LatLon | null;
}

interface PlaceOption {
  id: string;
  title: string;
  shortTitle: string;
  address: string;
  coords: LatLon;
}

function makeStop(partial?: Partial<StopDraft>): StopDraft {
  return {
    key: Math.random().toString(36).slice(2, 10),
    title: '',
    desc: '',
    placeId: null,
    placeLabel: '',
    coords: null,
    ...partial,
  };
}

// ---------- editor ----------

function RouteEditor({ record }: { record?: CulturalRouteDto }) {
  const notify = useNotify();
  const redirect = useRedirect();
  const isEdit = Boolean(record?.dbId);

  const [title, setTitle] = useState(record?.title ?? '');
  const [audience, setAudience] = useState(record?.audience ?? '');
  const [description, setDescription] = useState(record?.description ?? '');
  const [duration, setDuration] = useState(record?.duration ?? '');
  const [budget, setBudget] = useState(record?.budget ?? '');
  const [status, setStatus] = useState<'draft' | 'published'>(record?.status ?? 'published');

  const [stops, setStops] = useState<StopDraft[]>(() =>
    record?.stops?.length
      ? record.stops.map((s) =>
          makeStop({
            title: s.title,
            desc: s.desc,
            placeId: s.placeId,
            placeLabel: s.placeId ?? '',
            coords: s.coords ?? null,
          }),
        )
      : [],
  );

  const [placeQuery, setPlaceQuery] = useState('');
  const [placeMenuOpen, setPlaceMenuOpen] = useState(false);
  const [allPlaces, setAllPlaces] = useState<PlaceOption[]>([]);
  const [mapInstance, setMapInstance] = useState<YMapsMapInstance | null>(null);
  const [ymapsApi, setYmapsApi] = useState<YMapsApi | null>(null);
  const [routingMode, setRoutingMode] = useState<RoutingMode>('pedestrian');
  const [routeResult, setRouteResult] = useState<NativeRouteResult | null>(null);
  const [routing, setRouting] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const mapRef = useCallback((m: unknown) => {
    setMapInstance((m as YMapsMapInstance | null) ?? null);
  }, []);

  const handleYmapsLoad = useCallback((ymapsObj: unknown) => {
    setYmapsApi((ymapsObj as YMapsApi) ?? null);
  }, []);

  useEffect(() => {
    void api.places.getAll(null, null).then((res) => {
      if (res.ok) {
        setAllPlaces(res.data as unknown as PlaceOption[]);
      }
    });
  }, []);

  // Resolve human labels for placeIds once places are loaded
  useEffect(() => {
    if (allPlaces.length === 0) return;
    setStops((prev) =>
      prev.map((s) => {
        if (!s.placeId) return s;
        const found = allPlaces.find((p) => p.id === s.placeId);
        if (!found) return s;
        const nextLabel = found.shortTitle || found.title;
        const nextCoords = s.coords ?? found.coords;
        if (s.placeLabel === nextLabel && s.coords) return s;
        return { ...s, placeLabel: nextLabel, coords: nextCoords };
      }),
    );
  }, [allPlaces]);

  const filteredPlaces = useMemo(() => {
    const q = placeQuery.trim().toLowerCase();
    const list = q
      ? allPlaces.filter(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            p.shortTitle.toLowerCase().includes(q) ||
            p.address.toLowerCase().includes(q),
        )
      : allPlaces;
    return list.slice(0, 12);
  }, [allPlaces, placeQuery]);

  const addStopFromPlace = useCallback(
    (place: PlaceOption) => {
      setStops((prev) => [
        ...prev,
        makeStop({
          title: place.shortTitle || place.title,
          desc: place.address,
          placeId: place.id,
          placeLabel: place.shortTitle || place.title,
          coords: place.coords,
        }),
      ]);
      setPlaceQuery('');
      setPlaceMenuOpen(false);
      mapInstance?.setCenter(place.coords, Math.max(mapInstance.getZoom(), 15), { duration: 300 });
    },
    [mapInstance],
  );

  const updateStop = useCallback((key: string, patch: Partial<StopDraft>) => {
    setStops((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  }, []);

  const removeStop = useCallback((key: string) => {
    setStops((prev) => prev.filter((s) => s.key !== key));
  }, []);

  const moveStop = useCallback((key: string, dir: -1 | 1) => {
    setStops((prev) => {
      const idx = prev.findIndex((s) => s.key === key);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
      return copy;
    });
  }, []);

  const stopsWithCoords = useMemo(() => stops.filter((s) => s.coords !== null), [stops]);
  const stopsKey = useMemo(
    () => stopsWithCoords.map((s) => `${s.coords![0].toFixed(5)},${s.coords![1].toFixed(5)}`).join('|'),
    [stopsWithCoords],
  );

  const abortRef = useRef<AbortController | null>(null);

  // Build native street-following route whenever stop coords or mode change
  useEffect(() => {
    abortRef.current?.abort();
    if (stopsWithCoords.length < 2) {
      setRouteResult(null);
      setRouting(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setRouting(true);

    const timer = window.setTimeout(() => {
      void buildNativeRoute({
        points: stopsWithCoords.map((s) => s.coords!),
        mode: routingMode,
        ymapsApi,
        signal: controller.signal,
      })
        .then((res) => {
          if (!controller.signal.aborted) {
            setRouteResult(res);
          }
        })
        .catch(() => {
          // Ignore AbortError
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setRouting(false);
          }
        });
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopsKey, routingMode, ymapsApi]);

  const handleFitBounds = useCallback(() => {
    if (!mapInstance) return;
    const pts =
      routeResult && routeResult.coordinates.length >= 2
        ? routeResult.coordinates
        : stopsWithCoords.map((s) => s.coords!);
    const bounds = computeBounds(pts);
    if (bounds) {
      mapInstance.setBounds(bounds, { checkZoomRange: true, zoomMargin: 48, duration: 320 });
    }
  }, [mapInstance, routeResult, stopsWithCoords]);

  // Fit bounds once when opening an existing route on the map
  const didInitialFitRef = useRef(false);
  useEffect(() => {
    if (!mapInstance || didInitialFitRef.current || stopsWithCoords.length < 2) return;
    didInitialFitRef.current = true;
    const bounds = computeBounds(stopsWithCoords.map((s) => s.coords!));
    if (bounds) {
      mapInstance.setBounds(bounds, { checkZoomRange: true, zoomMargin: 56 });
    }
  }, [mapInstance, stopsWithCoords]);

  const handleOptimize = useCallback(() => {
    if (stopsWithCoords.length < 3) {
      notify('Для оптимизации нужно минимум 3 остановки с координатами', { type: 'info' });
      return;
    }
    const optimized = optimizeRouteStops(stops);
    if (optimized.savedMeters > 0) {
      setStops(optimized.stops);
      notify(`Порядок оптимизирован — маршрут короче на ${formatDistanceRu(optimized.savedMeters)}`, {
        type: 'success',
      });
    } else {
      notify('Текущий порядок остановок уже оптимален', { type: 'info' });
    }
  }, [stops, stopsWithCoords.length, notify]);

  const handleMapClick = useCallback((e: YMapsEvent) => {
    const coords = e.get('coords') as LatLon | undefined;
    if (!coords) return;
    const draft = makeStop({ coords, title: '' });
    setStops((prev) => [...prev, { ...draft, title: `Остановка #${prev.length + 1}` }]);
    // Fill readable street/object name asynchronously without blocking editing
    void reverseGeocodeLabel(coords[0], coords[1]).then((label) => {
      if (!label) return;
      setStops((prev) =>
        prev.map((s) =>
          s.key === draft.key && /^Остановка #\d+$/.test(s.title)
            ? { ...s, title: label }
            : s,
        ),
      );
    });
  }, []);

  const handleSave = useCallback(async () => {
    setError('');
    if (!title.trim()) return setError('Укажите название маршрута');
    if (stops.length === 0) return setError('Добавьте хотя бы одну остановку (кликом по карте или из списка мест)');
    for (const s of stops) {
      if (!s.title.trim()) return setError('У всех остановок должно быть название');
      if (!s.coords) return setError(`У остановки «${s.title || 'без названия'}» нет координат`);
    }

    setSaving(true);
    const payload = {
      title: title.trim(),
      audience: audience.trim(),
      description: description.trim(),
      duration: duration.trim(),
      budget: budget.trim(),
      status,
      stops: stops.map((s) => ({
        title: s.title.trim(),
        desc: s.desc.trim(),
        placeId: s.placeId,
        lat: s.coords?.[0] ?? null,
        lon: s.coords?.[1] ?? null,
      })),
    };

    try {
      const res =
        isEdit && record?.dbId
          ? await api.culturalRoutes.update(record.dbId, payload)
          : await api.culturalRoutes.create(payload);

      if (!res.ok) {
        const msg = res.data?.error || `Ошибка сохранения (код ${res.status})`;
        setError(msg);
        notify(msg, { type: 'error' });
        return;
      }

      notify(isEdit ? 'Маршрут обновлён' : 'Маршрут создан', { type: 'success' });
      redirect('list', 'routes');
    } catch (e) {
      const msg = (e as Error).message || 'Ошибка сохранения';
      setError(msg);
      notify(msg, { type: 'error' });
    } finally {
      setSaving(false);
    }
  }, [title, audience, description, duration, budget, status, stops, isEdit, record, notify, redirect]);

  const handleDelete = useCallback(async () => {
    if (!isEdit || !record?.dbId) return;
    if (!window.confirm(`Удалить маршрут «${record.title}»?`)) return;
    setDeleting(true);
    try {
      const res = await api.culturalRoutes.remove(record.dbId);
      if (!res.ok) {
        const msg = res.data?.error || 'Не удалось удалить маршрут';
        setError(msg);
        notify(msg, { type: 'error' });
        return;
      }
      notify('Маршрут удалён', { type: 'success' });
      redirect('list', 'routes');
    } finally {
      setDeleting(false);
    }
  }, [isEdit, record, notify, redirect]);

  const fallbackCoords = stopsWithCoords.map((s) => s.coords!);
  const isNativeRouted =
    routeResult !== null && routeResult.source !== 'direct' && routeResult.coordinates.length >= 2;
  const polylineCoords =
    routeResult && routeResult.coordinates.length >= 2 ? routeResult.coordinates : fallbackCoords;

  const inputStyle: React.CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    padding: '8px 10px',
    border: '1px solid #cbd5e1',
    borderRadius: 8,
    fontSize: 13.5,
    background: '#fff',
  };

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', lg: 'minmax(350px, 430px) 1fr' },
        gap: 2.5,
        minHeight: '76vh',
        p: 2.5,
      }}
    >
      {/* Left — metadata & interactive stops list */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label style={{ fontSize: 12.5, fontWeight: 600, color: '#334155' }}>
          Название маршрута *
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Например: Исторический центр за 2 часа"
            style={{ ...inputStyle, marginTop: 4 }}
            required
          />
        </label>

        <div>
          <label style={{ fontSize: 12.5, fontWeight: 600, color: '#334155', display: 'block' }}>
            Аудитория
            <input
              type="text"
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              style={{ ...inputStyle, marginTop: 4 }}
              placeholder="Семья с детьми, Для двоих…"
            />
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            {AUDIENCE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAudience(preset)}
                style={{
                  padding: '3px 9px',
                  borderRadius: 999,
                  fontSize: 11.5,
                  border: audience === preset ? '1px solid #236e40' : '1px solid #cbd5e1',
                  background: audience === preset ? '#eaf3ea' : '#f8fafc',
                  color: audience === preset ? '#236e40' : '#475569',
                  cursor: 'pointer',
                }}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <label style={{ fontSize: 12.5, fontWeight: 600, color: '#334155' }}>
          Описание
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            style={{ ...inputStyle, marginTop: 4, minHeight: 58, resize: 'vertical' }}
            placeholder="Коротко о том, что увидят гости по пути…"
            rows={2}
          />
        </label>

        <div style={{ display: 'flex', gap: 8 }}>
          <label style={{ fontSize: 12.5, fontWeight: 600, color: '#334155', flex: 1 }}>
            Длительность
            <input
              type="text"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              style={{ ...inputStyle, marginTop: 4 }}
              placeholder="2–3 ч"
            />
          </label>
          <label style={{ fontSize: 12.5, fontWeight: 600, color: '#334155', flex: 1 }}>
            Бюджет
            <input
              type="text"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              style={{ ...inputStyle, marginTop: 4 }}
              placeholder="Бесплатно / до 500 ₽"
            />
          </label>
        </div>

        <label style={{ fontSize: 12.5, fontWeight: 600, color: '#334155' }}>
          Статус публикации
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as 'draft' | 'published')}
            style={{ ...inputStyle, marginTop: 4 }}
          >
            <option value="published">Опубликовано</option>
            <option value="draft">Черновик</option>
          </select>
        </label>

        {/* Stops section */}
        <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 12, marginTop: 4 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 8,
            }}
          >
            <span style={{ fontWeight: 700, fontSize: 13.5, color: '#0f172a' }}>
              Остановки маршрута ({stops.length})
            </span>
            {stopsWithCoords.length >= 3 && (
              <button
                type="button"
                onClick={handleOptimize}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '4px 10px',
                  borderRadius: 999,
                  border: '1px solid #236e40',
                  background: '#eaf3ea',
                  color: '#236e40',
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Sparkles size={12} />
                Оптимизировать порядок
              </button>
            )}
          </div>

          {/* Search existing places */}
          <div style={{ position: 'relative', marginBottom: 10 }}>
            <input
              type="text"
              value={placeQuery}
              onFocus={() => setPlaceMenuOpen(true)}
              onBlur={() => setTimeout(() => setPlaceMenuOpen(false), 180)}
              onChange={(e) => {
                setPlaceQuery(e.target.value);
                setPlaceMenuOpen(true);
              }}
              placeholder="Поиск по названию или адресу"
              style={inputStyle}
            />
            {placeMenuOpen && filteredPlaces.length > 0 && (
              <ul
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 4px)',
                  left: 0,
                  right: 0,
                  zIndex: 1000,
                  listStyle: 'none',
                  margin: 0,
                  padding: 4,
                  maxHeight: 200,
                  overflowY: 'auto',
                  background: '#fff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 10,
                  boxShadow: '0 10px 24px rgba(15,23,42,0.12)',
                }}
              >
                {filteredPlaces.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => addStopFromPlace(p)}
                      style={{
                        display: 'block',
                        width: '100%',
                        textAlign: 'left',
                        padding: '7px 10px',
                        border: 'none',
                        borderRadius: 8,
                        background: 'transparent',
                        cursor: 'pointer',
                        fontSize: 13,
                      }}
                    >
                      <strong>{p.shortTitle || p.title}</strong>
                      <br />
                      <small style={{ color: '#64748b' }}>{p.address}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Stops list */}
          {stops.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                maxHeight: 300,
                overflowY: 'auto',
                paddingRight: 2,
              }}
            >
              {stops.map((s, i) => (
                <div
                  key={s.key}
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: 10,
                    padding: 10,
                    background: s.coords ? '#f8fafc' : '#fff7ed',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <span
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 999,
                        background: '#1c1a17',
                        color: '#fff',
                        fontSize: 11,
                        fontWeight: 700,
                        display: 'grid',
                        placeItems: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {i + 1}
                    </span>
                    <input
                      type="text"
                      value={s.title}
                      onChange={(e) => updateStop(s.key, { title: e.target.value })}
                      placeholder="Название остановки"
                      style={{ ...inputStyle, flex: 1, padding: '5px 8px' }}
                    />
                    {s.coords && (
                      <button
                        type="button"
                        onClick={() =>
                          mapInstance?.setCenter(s.coords!, 16, { duration: 300 })
                        }
                        title="Показать на карте"
                        style={{
                          border: '1px solid #e2e8f0',
                          borderRadius: 6,
                          background: '#fff',
                          padding: 4,
                          cursor: 'pointer',
                        }}
                      >
                        <Crosshair size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => moveStop(s.key, -1)}
                      disabled={i === 0}
                      title="Выше"
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: 6,
                        background: '#fff',
                        padding: 4,
                        cursor: i === 0 ? 'default' : 'pointer',
                        opacity: i === 0 ? 0.35 : 1,
                      }}
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveStop(s.key, 1)}
                      disabled={i === stops.length - 1}
                      title="Ниже"
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: 6,
                        background: '#fff',
                        padding: 4,
                        cursor: i === stops.length - 1 ? 'default' : 'pointer',
                        opacity: i === stops.length - 1 ? 0.35 : 1,
                      }}
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeStop(s.key)}
                      title="Удалить"
                      style={{
                        border: '1px solid #fecaca',
                        borderRadius: 6,
                        background: '#fef2f2',
                        color: '#dc2626',
                        padding: 4,
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  <input
                    type="text"
                    value={s.desc}
                    onChange={(e) => updateStop(s.key, { desc: e.target.value })}
                    placeholder="Короткое описание остановки"
                    style={{ ...inputStyle, padding: '5px 8px', fontSize: 12.5, marginBottom: 4 }}
                  />
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 8,
                      fontSize: 11,
                      color: '#64748b',
                    }}
                  >
                    <span>{s.placeLabel ? `Метка: ${s.placeLabel}` : 'Произвольная точка'}</span>
                    {s.coords && (
                      <span style={{ color: '#15803d', fontFamily: 'monospace' }}>
                        {s.coords[0].toFixed(4)}, {s.coords[1].toFixed(4)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div style={{ marginTop: 8, fontSize: 12, color: '#64748b' }}>
            {stops.length ? 'Перетащите точку на карте, чтобы изменить маршрут.'
              : 'Выберите первую остановку в списке или на карте.'}
          </div>
        </div>

        {error && (
          <div
            style={{
              padding: '8px 12px',
              borderRadius: 8,
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#dc2626',
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            {error}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 8 }}>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || deleting}
            style={{
              flex: 1,
              padding: '10px 18px',
              background: '#236e40',
              color: '#fff',
              border: 'none',
              borderRadius: 10,
              fontWeight: 600,
              fontSize: 14,
              cursor: saving ? 'not-allowed' : 'pointer',
              opacity: saving ? 0.65 : 1,
            }}
          >
            {saving ? 'Сохранение…' : isEdit ? 'Сохранить изменения' : 'Создать маршрут'}
          </button>

          <button
            type="button"
            onClick={() => redirect('list', 'routes')}
            style={{
              padding: '10px 16px',
              background: '#fff',
              color: '#334155',
              border: '1px solid #cbd5e1',
              borderRadius: 10,
              fontWeight: 600,
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            Отмена
          </button>

          {isEdit && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={deleting || saving}
              title="Удалить маршрут"
              style={{
                padding: '10px 12px',
                background: '#fef2f2',
                color: '#dc2626',
                border: '1px solid #fecaca',
                borderRadius: 10,
                cursor: deleting ? 'wait' : 'pointer',
              }}
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Right — interactive native routing map */}
      <div
        style={{
          minHeight: 520,
          borderRadius: 14,
          overflow: 'hidden',
          border: '1px solid #e2e8f0',
          position: 'relative',
          background: '#f1f5f9',
        }}
      >
        {/* Top floating controls */}
        <div
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            right: 12,
            zIndex: 20,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              pointerEvents: 'auto',
              display: 'inline-flex',
              background: 'rgba(255,255,255,0.95)',
              border: '1px solid #cbd5e1',
              borderRadius: 999,
              padding: 3,
              boxShadow: '0 4px 14px rgba(15,23,42,0.1)',
            }}
          >
            <button
              type="button"
              onClick={() => setRoutingMode('pedestrian')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '5px 12px',
                borderRadius: 999,
                border: 'none',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                background: routingMode === 'pedestrian' ? '#1c1a17' : 'transparent',
                color: routingMode === 'pedestrian' ? '#fff' : '#334155',
              }}
            >
              <Footprints size={14} />
              Пешком
            </button>
            <button
              type="button"
              onClick={() => setRoutingMode('auto')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '5px 12px',
                borderRadius: 999,
                border: 'none',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                background: routingMode === 'auto' ? '#1c1a17' : 'transparent',
                color: routingMode === 'auto' ? '#fff' : '#334155',
              }}
            >
              <Car size={14} />
              На авто
            </button>
          </div>

          {stopsWithCoords.length >= 2 && (
            <button
              type="button"
              onClick={handleFitBounds}
              style={{
                pointerEvents: 'auto',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '7px 12px',
                borderRadius: 999,
                border: '1px solid #cbd5e1',
                background: 'rgba(255,255,255,0.95)',
                color: '#0f172a',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                boxShadow: '0 4px 14px rgba(15,23,42,0.1)',
              }}
            >
              <Maximize2 size={13} />
              Весь маршрут
            </button>
          )}
        </div>

        <YMaps query={YMAPS_QUERY}>
          <Map
            defaultState={{ center: INITIAL_CENTER, zoom: 14, behaviors: ['default'] }}
            modules={MAP_MODULES}
            onLoad={handleYmapsLoad}
            instanceRef={mapRef}
            onClick={(e: unknown) => handleMapClick(e as YMapsEvent)}
            width="100%"
            height="100%"
            options={{ suppressMapOpenBlock: true }}
          >
            {stopsWithCoords.map((s, i) => (
              <Placemark
                key={s.key}
                geometry={s.coords!}
                properties={{
                  iconContent: String(i + 1),
                  hintContent: `${i + 1}. ${s.title || 'Точка'}`,
                }}
                options={{
                  draggable: true,
                  preset: 'islands#darkGreenCircleIcon',
                }}
                onDragEnd={(e: unknown) => {
                  const ev = e as YMapsEvent;
                  const target = ev.get('target') as {
                    geometry?: { getCoordinates?: () => LatLon };
                  };
                  const coords = target?.geometry?.getCoordinates?.();
                  if (coords) updateStop(s.key, { coords });
                }}
              />
            ))}

            {polylineCoords.length >= 2 && (
              <Polyline
                geometry={polylineCoords}
                options={{
                  strokeColor: isNativeRouted ? '#1c1a17' : '#64748b',
                  strokeWidth: isNativeRouted ? 5 : 3,
                  strokeStyle: isNativeRouted ? 'solid' : 'shortdash',
                  strokeOpacity: 0.9,
                }}
              />
            )}

            <ZoomControl options={{ size: 'small', position: { right: 14, bottom: 72 } }} />
          </Map>
        </YMaps>

        {/* Bottom route telemetry bar */}
        {stopsWithCoords.length >= 2 && (
          <div
            style={{
              position: 'absolute',
              bottom: 14,
              left: 14,
              right: 14,
              zIndex: 20,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              background: 'rgba(255,255,255,0.96)',
              border: '1px solid #cbd5e1',
              borderRadius: 12,
              padding: '9px 14px',
              boxShadow: '0 8px 24px rgba(15,23,42,0.12)',
              fontSize: 12.5,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <RouteIcon size={15} color="#236e40" />
              {routing ? (
                <span style={{ color: '#236e40', fontWeight: 600 }}>
                  Прокладываем маршрут по улицам…
                </span>
              ) : routeResult ? (
                <>
                  <strong>{formatDistanceRu(routeResult.distanceMeters)}</strong>
                  <span style={{ color: '#64748b' }}>·</span>
                  <strong>~{formatDurationRu(routeResult.durationSeconds)}</strong>
                  <span
                    style={{
                      padding: '2px 8px',
                      borderRadius: 999,
                      background: isNativeRouted ? '#ecfdf5' : '#f1f5f9',
                      color: isNativeRouted ? '#15803d' : '#475569',
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  >
                    {SOURCE_LABELS[routeResult.source]}
                  </span>
                </>
              ) : null}
            </div>

            {routeResult && !routing && (
              <button
                type="button"
                onClick={() => setDuration(`~${formatDurationRu(routeResult.durationSeconds)}`)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  color: '#0f172a',
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Подставить в длительность
              </button>
            )}
          </div>
        )}
      </div>
    </Box>
  );
}

// ---------- list / create / edit ----------

const routeFilters = [
  <TextInput
    key="search"
    source="search"
    label="Поиск"
    alwaysOn
    placeholder="Название или аудитория"
  />,
  <SelectInput
    key="status"
    source="status"
    label="Статус"
    choices={STATUS_CHOICES}
    alwaysOn
    emptyText="Все статусы"
  />,
];

export const RouteList = () => (
  <List
    title="Маршруты"
    filters={routeFilters}
    sort={{ field: 'title', order: 'ASC' }}
    perPage={50}
    exporter={false}
    empty={
      <AdminEmpty
        title="Маршрутов пока нет"
        description="Создайте первый культурный маршрут — точки можно выбрать на карте, а линия проложится по реальным улицам."
        canCreate
        createLabel="Создать маршрут"
      />
    }
  >
    <Datagrid rowClick="edit" bulkActionButtons={false}>
      <TextField source="title" label="Название" />
      <TextField source="audience" label="Аудитория" emptyText="—" />
      <TextField source="duration" label="Длительность" emptyText="—" />
      <FunctionField
        label="Остановок"
        sortable={false}
        render={(r: CulturalRouteDto) => (
          <Chip size="small" label={`${r.stops?.length ?? 0}`} variant="outlined" />
        )}
      />
      <FunctionField
        label="Статус"
        sortBy="status"
        render={(r: { status?: string }) => (
          <Chip
            size="small"
            label={statusNames[r.status || ''] || r.status || '—'}
            color={r.status === 'published' ? 'success' : 'default'}
            variant={r.status === 'published' ? 'filled' : 'outlined'}
          />
        )}
      />
    </Datagrid>
  </List>
);

export const RouteCreate = () => (
  <Create title="Новый культурный маршрут" redirect="list">
    <RouteEditor />
  </Create>
);

export const RouteEdit = () => (
  <Edit title="Редактирование маршрута" redirect="list">
    <RouteEditInner />
  </Edit>
);

function RouteEditInner() {
  const record = useRecordContext<CulturalRouteDto>();
  if (!record) return <Loading />;
  return <RouteEditor key={record.dbId ?? record.id} record={record} />;
}
