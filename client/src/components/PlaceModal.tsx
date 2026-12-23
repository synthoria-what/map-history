import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Map, Placemark, YMaps } from '@pbe/react-yandex-maps';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Crosshair,
  History,
  ImagePlus,
  Loader2,
  MapPin,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '@/context';
import { api, type PlacePayload } from '@/api';
import type { Place } from '@/types';
import { showToast } from '@/utils';
import { PLACE_CATEGORIES } from '@/lib/markers';
import type { LatLon, YMapsEvent, YMapsMapInstance } from '@/lib/routing';

const DEFAULT_COORDS: LatLon = [55.1644, 61.4026];
const YMAPS_QUERY = {
  apikey: import.meta.env.VITE_YANDEX_API_KEY || '',
  lang: 'ru_RU' as const,
};
const PLACEMARK_OPTIONS = { draggable: true };

// Feature toggle via client/.env:
// VITE_ENABLE_USER_NEWS=true enables the contemporary events/news layer ("Сегодня · 2027")
// inside the user place modal. When false (default), regular users add only the place marker
// and archival description while contemporary news/afisha items are managed in the admin panel.
const USER_NEWS_ENABLED = import.meta.env.VITE_ENABLE_USER_NEWS === 'true';

const ABBREVIATIONS: [RegExp, string][] = [
  [/^улица\s+/i, 'ул. '],
  [/\s+улица$/i, ' ул.'],
  [/^проспект\s+/i, 'пр-т '],
  [/\s+проспект$/i, ' пр-т'],
  [/^переулок\s+/i, 'пер. '],
  [/\s+переулок$/i, ' пер.'],
  [/^бульвар\s+/i, 'б-р '],
  [/^площадь\s+/i, 'пл. '],
  [/\s+площадь$/i, ' пл.'],
];

async function reverseGeocode(lat: number, lon: number): Promise<string | null> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=ru&lat=${lat}&lon=${lon}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    display_name?: string;
    address?: Record<string, string>;
  };
  const a = data.address || {};
  let street = a.road || a.pedestrian || a.footway || a.square || '';
  for (const [re, short] of ABBREVIATIONS) street = street.replace(re, short);
  if (street) return a.house_number ? `${street}, ${a.house_number}` : street;
  const name = a.amenity || a.building || a.tourism || a.leisure || a.park;
  if (name) return name;
  return data.display_name
    ? data.display_name.split(',').slice(0, 2).join(',').trim()
    : null;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.readAsDataURL(file);
  });
}

interface Props {
  open: boolean;
  place: Place | null;
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}

type StepKind = 'location' | 'today' | 'archive';

interface StepItem {
  kind: StepKind;
  num: number;
  title: string;
  sub: string;
}

export function PlaceModal({ open, place, onClose, onSaved, onDeleted }: Props) {
  const { user, openAuthModal } = useApp();

  const steps = useMemo<StepItem[]>(() => {
    if (USER_NEWS_ENABLED) {
      return [
        { kind: 'location', num: 1, title: 'Точка на карте', sub: 'Локация и категория' },
        { kind: 'today', num: 2, title: 'Сегодня · 2027', sub: 'События и новости' },
        { kind: 'archive', num: 3, title: 'Что было раньше', sub: 'Архив и публикация' },
      ];
    }
    return [
      { kind: 'location', num: 1, title: 'Точка на карте', sub: 'Локация и категория' },
      { kind: 'archive', num: 2, title: 'Описание и архив', sub: 'История места и фото' },
    ];
  }, []);

  const [stepIndex, setStepIndex] = useState(0);
  const [title, setTitle] = useState('');
  const [shortTitle, setShortTitle] = useState('');
  const [address, setAddress] = useState('');
  const [lat, setLat] = useState('55.1644');
  const [lon, setLon] = useState('61.4026');
  const [category, setCategory] = useState('other');
  const [descToday, setDescToday] = useState('');
  const [descHistory, setDescHistory] = useState('');

  const [todayFile, setTodayFile] = useState<File | null>(null);
  const [todayPreview, setTodayPreview] = useState<string | null>(null);
  const [historyFile, setHistoryFile] = useState<File | null>(null);
  const [historyPreview, setHistoryPreview] = useState<string | null>(null);

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [coordsSelected, setCoordsSelected] = useState(false);
  const [mapInstance, setMapInstance] = useState<YMapsMapInstance | null>(null);
  const [addressTouched, setAddressTouched] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const geocodeSeq = useRef(0);

  const isEdit = !!place && place.type === 'user' && place.id.startsWith('user-');
  const activeStep = steps[Math.min(stepIndex, steps.length - 1)] ?? steps[0];
  const isLastStep = stepIndex >= steps.length - 1;

  const mapRef = useCallback((map: unknown) => {
    setMapInstance((map as YMapsMapInstance | null) ?? null);
  }, []);

  const fillAddress = useCallback(async (latNum: number, lonNum: number, force = false) => {
    const seq = ++geocodeSeq.current;
    setGeocoding(true);
    try {
      const found = await reverseGeocode(latNum, lonNum);
      if (seq !== geocodeSeq.current) return;
      if (found) {
        setAddress(found);
        if (force) setAddressTouched(false);
      } else if (force) {
        showToast('Не удалось определить адрес для этой точки');
      }
    } catch {
      if (force) showToast('Сервис адресов недоступен, введите адрес вручную');
    } finally {
      if (seq === geocodeSeq.current) setGeocoding(false);
    }
  }, []);

  const pickCoords = useCallback(
    (coords: number[]) => {
      setLat(coords[0].toFixed(6));
      setLon(coords[1].toFixed(6));
      setCoordsSelected(true);
      if (!addressTouched) void fillAddress(coords[0], coords[1]);
    },
    [addressTouched, fillAddress],
  );

  useEffect(() => {
    if (!open) return;
    setStepIndex(0);
    setError('');
    const coords = place?.coords ?? DEFAULT_COORDS;
    setLat(String(coords[0]));
    setLon(String(coords[1]));
    setTitle(place?.title || '');
    setShortTitle(place?.shortTitle || '');
    setAddress(place?.address || '');
    setCategory(place?.category || 'other');
    setDescToday(place?.today?.desc || '');
    setDescHistory(place?.history?.desc || '');
    setTodayFile(null);
    setHistoryFile(null);
    setTodayPreview(place?.images?.today || null);
    setHistoryPreview(place?.images?.history || null);
    setCoordsSelected(!!place);
    setAddressTouched(!!place?.address);
    if (place && !isEdit && !place.address) {
      void fillAddress(coords[0], coords[1]);
    }
  }, [open, place, isEdit, fillAddress]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!mapInstance || activeStep.kind !== 'location') return;
    const timer = setTimeout(() => mapInstance.container.fitToViewport(), 120);
    return () => clearTimeout(timer);
  }, [mapInstance, activeStep.kind]);

  useEffect(() => {
    if (!mapInstance) return;
    const latNum = parseFloat(lat);
    const lonNum = parseFloat(lon);
    if (isNaN(latNum) || isNaN(lonNum)) return;
    mapInstance.setCenter([latNum, lonNum], mapInstance.getZoom() < 15 ? 16 : mapInstance.getZoom());
  }, [lat, lon, mapInstance]);

  if (!open) return null;

  if (!user) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Требуется авторизация"
        className="fixed inset-0 z-[90] flex items-center justify-center p-4"
      >
        <div
          aria-hidden="true"
          onClick={onClose}
          className="absolute inset-0 bg-primary/55 backdrop-blur-sm"
        />
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative z-10 w-full max-w-md rounded-3xl border border-border bg-card p-7 text-center shadow-2xl"
        >
          <div className="mx-auto mb-4 grid size-12 place-items-center rounded-2xl bg-accent/10 text-accent">
            <MapPin className="size-6" />
          </div>
          <h2 className="font-display text-3xl font-semibold text-foreground">
            Требуется авторизация
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Войдите или создайте аккаунт, чтобы добавлять свои культурные и исторические метки на
            карту Челябинска.
          </p>
          <div className="mt-6 flex gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] flex-1 cursor-pointer rounded-full border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                openAuthModal('login');
              }}
              className="min-h-[44px] flex-1 cursor-pointer rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
            >
              Войти
            </button>
          </div>
        </div>
      </div>
    );
  }

  const validateLocationStep = (): boolean => {
    if (!title.trim()) {
      setError('Укажите полное название места на шаге 1');
      return false;
    }
    if (!shortTitle.trim()) {
      setError('Укажите короткое название для подписи на карте (шаг 1)');
      return false;
    }
    if (!address.trim()) {
      setError('Укажите адрес или выберите точку на мини-карте (шаг 1)');
      return false;
    }
    if (!category) {
      setError('Выберите категорию культурного объекта (шаг 1)');
      return false;
    }
    const latNum = parseFloat(lat);
    const lonNum = parseFloat(lon);
    if (isNaN(latNum) || isNaN(lonNum)) {
      setError('Координаты указаны в неверном формате');
      return false;
    }
    setError('');
    return true;
  };

  // Allow free switching between all step tabs so users can inspect or fill any step in any order
  const selectStep = (nextIndex: number) => {
    setError('');
    setStepIndex(Math.max(0, Math.min(steps.length - 1, nextIndex)));
  };

  const handleNextStep = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (activeStep.kind === 'location' && !validateLocationStep()) {
      return;
    }
    setError('');
    setStepIndex((idx) => Math.min(steps.length - 1, idx + 1));
  };

  const handleFileSelect = async (file: File | undefined, kind: 'today' | 'history') => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Выберите файл изображения (JPG, PNG, WebP)');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (kind === 'today') {
        setTodayFile(file);
        setTodayPreview(dataUrl);
      } else {
        setHistoryFile(file);
        setHistoryPreview(dataUrl);
      }
      setError('');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Never auto-submit before the user is actually on the final step
    if (!isLastStep) {
      if (activeStep.kind === 'location' && !validateLocationStep()) return;
      setError('');
      setStepIndex((idx) => Math.min(steps.length - 1, idx + 1));
      return;
    }

    if (!validateLocationStep()) {
      setStepIndex(0);
      return;
    }

    setError('');
    setLoading(true);

    const placeData: PlacePayload = {
      title: title.trim(),
      shortTitle: shortTitle.trim(),
      address: address.trim(),
      lat: parseFloat(lat),
      lon: parseFloat(lon),
      category,
      descriptionToday: USER_NEWS_ENABLED || isEdit ? descToday.trim() : '',
      descriptionHistory: descHistory.trim(),
    };

    try {
      if (todayFile && USER_NEWS_ENABLED) {
        const dataUrl = await readFileAsDataUrl(todayFile);
        const up = await api.upload(dataUrl);
        if (!up.ok) {
          throw new Error((up.data as { error?: string }).error || 'Ошибка загрузки фото 2027');
        }
        placeData.imageToday = up.data.url;
      }
      if (historyFile) {
        const dataUrl = await readFileAsDataUrl(historyFile);
        const up = await api.upload(dataUrl);
        if (!up.ok) {
          throw new Error(
            (up.data as { error?: string }).error || 'Ошибка загрузки архивного фото',
          );
        }
        placeData.imageHistory = up.data.url;
      }
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
      return;
    }

    const result = isEdit
      ? await api.places.update(place.id, placeData)
      : await api.places.create(placeData);

    setLoading(false);

    if (result.ok) {
      showToast(
        isEdit
          ? 'Изменения сохранены и отправлены на проверку'
          : 'Метка отправлена на проверку — она появится на карте после одобрения',
        5000,
      );
      onSaved();
    } else {
      setError((result.data as { error?: string }).error || 'Ошибка сохранения метки');
    }
  };

  const handleDelete = async () => {
    if (!place) return;
    if (!confirm('Вы уверены, что хотите удалить эту метку?')) return;
    const result = await api.places.delete(place.id);
    if (result.ok) {
      showToast('Метка удалена');
      onDeleted();
    } else {
      setError((result.data as { error?: string }).error || 'Ошибка удаления');
    }
  };

  const markerCoords: LatLon = [
    parseFloat(lat) || DEFAULT_COORDS[0],
    parseFloat(lon) || DEFAULT_COORDS[1],
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? 'Редактировать метку' : 'Добавить метку на карту'}
      className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-5"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-primary/55 backdrop-blur-sm"
      />
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 flex max-h-[92dvh] w-full max-w-[920px] flex-col overflow-hidden rounded-3xl border border-border bg-card text-foreground shadow-2xl"
      >
        <div className="shrink-0 border-b border-border bg-background/80 px-5 py-4 sm:px-7">
          <div className="flex items-center justify-between gap-4">
            <div>
              <span className="font-mono text-[10px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                Шаг {stepIndex + 1} из {steps.length} · Карта горожан
              </span>
              <h2 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
                {isEdit ? 'Редактировать метку' : 'Новая культурная метка'}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть окно"
              className="grid size-10 cursor-pointer place-items-center rounded-full border border-border bg-card text-foreground transition-colors hover:border-foreground"
            >
              <X className="size-4" />
            </button>
          </div>

          <div
            className={`mt-4 grid gap-2 ${steps.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}
            role="tablist"
            aria-label="Шаги создания метки"
          >
            {steps.map((s, idx) => {
              const active = stepIndex === idx;
              const completed = stepIndex > idx;
              return (
                <button
                  key={s.kind}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectStep(idx)}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-2xl border px-3 py-2 text-left transition-colors ${
                    active
                      ? 'border-accent bg-card shadow-xs'
                      : completed
                        ? 'border-border bg-card/75 hover:border-foreground/40'
                        : 'border-border/60 bg-muted/60 opacity-85 hover:border-foreground/40 hover:opacity-100'
                  }`}
                >
                  <span
                    className={`grid size-6 shrink-0 place-items-center rounded-full font-mono text-[11px] font-bold ${
                      active
                        ? 'bg-accent text-accent-foreground'
                        : completed
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-border text-muted-foreground'
                    }`}
                  >
                    {completed ? <Check className="size-3.5" /> : s.num}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-foreground">{s.title}</div>
                    <div className="hidden truncate text-[11px] text-muted-foreground sm:block">
                      {s.sub}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7">
            {error && (
              <div className="mb-4 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3 text-xs font-semibold text-accent">
                {error}
              </div>
            )}

            {activeStep.kind === 'location' && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="flex flex-col gap-3.5">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-foreground">
                      Полное название места *
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Например: Особняк купца Архипова"
                      className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none sm:text-sm"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-foreground">
                      Короткое название на карте *
                    </label>
                    <input
                      type="text"
                      value={shortTitle}
                      onChange={(e) => setShortTitle(e.target.value)}
                      placeholder="Особняк Архипова"
                      className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none sm:text-sm"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-foreground">
                      Адрес *
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => {
                          setAddress(e.target.value);
                          setAddressTouched(e.target.value.trim() !== '');
                        }}
                        placeholder={
                          geocoding
                            ? 'Определяем адрес по карте…'
                            : 'Подставится при клике на карту'
                        }
                        className="min-h-[44px] w-full rounded-xl border border-border bg-background py-2.5 pr-11 pl-3.5 text-base text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none sm:text-sm"
                      />
                      <button
                        type="button"
                        disabled={geocoding}
                        onClick={() => void fillAddress(markerCoords[0], markerCoords[1], true)}
                        title="Определить адрес по точке на карте"
                        aria-label="Определить адрес по точке на карте"
                        className="absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
                      >
                        {geocoding ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Crosshair className="size-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-2 block text-xs font-bold text-foreground">
                      Категория и иконка маркера *
                    </label>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
                      {PLACE_CATEGORIES.map((cat) => {
                        const selected = category === cat.value;
                        return (
                          <button
                            key={cat.value}
                            type="button"
                            onClick={() => setCategory(cat.value)}
                            className={`flex min-h-[42px] cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all ${
                              selected
                                ? 'border-accent bg-accent/8 font-bold text-foreground shadow-xs'
                                : 'border-border bg-background/70 text-foreground hover:border-foreground/40'
                            }`}
                          >
                            <img src={cat.icon} alt="" className="size-6 shrink-0" />
                            <span className="truncate text-xs">{cat.shortLabel}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="relative h-[320px] overflow-hidden rounded-2xl border border-border lg:h-full lg:min-h-[400px]">
                  <div className="pointer-events-none absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-full border border-border bg-card px-3.5 py-1.5 text-center font-mono text-[11px] font-semibold whitespace-nowrap text-foreground shadow-md">
                    {coordsSelected
                      ? 'Точка выбрана — перетащите метку'
                      : 'Кликните на карту для выбора точки'}
                  </div>

                  <YMaps query={YMAPS_QUERY}>
                    <Map
                      defaultState={{
                        center: markerCoords,
                        zoom: 16,
                        behaviors: ['default', '-scrollZoom'],
                      }}
                      instanceRef={mapRef}
                      onClick={(e: unknown) => {
                        const coords = (e as YMapsEvent).get('coords') as number[] | undefined;
                        if (coords) pickCoords(coords);
                      }}
                      width="100%"
                      height="100%"
                    >
                      <Placemark
                        geometry={markerCoords}
                        options={PLACEMARK_OPTIONS}
                        onDragEnd={(e: unknown) => {
                          const target = (e as YMapsEvent).get('target') as {
                            geometry?: { getCoordinates?: () => number[] };
                          };
                          const coords = target?.geometry?.getCoordinates?.();
                          if (coords) pickCoords(coords);
                        }}
                      />
                    </Map>
                  </YMaps>
                </div>
              </div>
            )}

            {activeStep.kind === 'today' && USER_NEWS_ENABLED && (
              <div className="mx-auto flex max-w-2xl flex-col gap-5">
                <div className="flex items-center gap-2.5 rounded-2xl border border-border bg-background px-4 py-3">
                  <Sparkles className="size-4.5 shrink-0 text-foreground" />
                  <p className="text-xs leading-relaxed text-foreground">
                    Расскажите, как это место живёт в <strong>2027 году</strong>: события, новости,
                    атмосфера или чем оно ценно для горожан сегодня.
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-foreground">
                    Описание современного слоя (2027)
                  </label>
                  <textarea
                    rows={4}
                    value={descToday}
                    onChange={(e) => setDescToday(e.target.value)}
                    placeholder="Что происходит здесь сегодня? Чем интересно это место для прогулок или семейного отдыха..."
                    className="w-full rounded-2xl border border-border bg-background p-4 text-base leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none sm:text-sm"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-xs font-bold text-foreground">
                    Фотография «Сегодня · 2027» (необязательно)
                  </label>
                  <PhotoDropzone
                    preview={todayPreview}
                    era="today"
                    onPick={(file) => void handleFileSelect(file, 'today')}
                    onClear={() => {
                      setTodayFile(null);
                      setTodayPreview(null);
                    }}
                  />
                </div>
              </div>
            )}

            {activeStep.kind === 'archive' && (
              <div className="mx-auto flex max-w-2xl flex-col gap-5">
                <div className="flex items-center gap-2.5 rounded-2xl border border-accent/30 bg-accent/8 px-4 py-3">
                  <History className="size-4.5 shrink-0 text-accent" />
                  <p className="text-xs leading-relaxed text-foreground">
                    Добавьте историческое описание метки <strong>«Что было раньше»</strong> и фото —
                    новости и события афиши для этой точки публикуются преподавателем в админ-панели.
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-foreground">
                    Историческая справка / описание места
                  </label>
                  <textarea
                    rows={4}
                    value={descHistory}
                    onChange={(e) => setDescHistory(e.target.value)}
                    placeholder="Что находилось здесь в XIX–XX веке? Годы постройки, архитекторы, интересные факты и городские легенды..."
                    className="w-full rounded-2xl border border-border bg-background p-4 text-base leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none sm:text-sm"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-xs font-bold text-foreground">
                    Фотография места / архивное фото (необязательно)
                  </label>
                  <PhotoDropzone
                    preview={historyPreview}
                    era="history"
                    onPick={(file) => void handleFileSelect(file, 'history')}
                    onClear={() => {
                      setHistoryFile(null);
                      setHistoryPreview(null);
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-background/85 px-5 py-3.5 sm:px-7">
            <div className="flex items-center gap-2">
              {stepIndex > 0 && (
                <button
                  key="modal-prev-btn"
                  type="button"
                  onClick={() => selectStep(stepIndex - 1)}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2.5 text-xs font-bold text-foreground transition-colors hover:border-foreground"
                >
                  <ArrowLeft className="size-3.5" />
                  <span>Назад</span>
                </button>
              )}

              {isEdit && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full border border-accent/40 bg-accent/8 px-3.5 py-2.5 text-xs font-bold text-accent transition-colors hover:bg-accent/15"
                >
                  <Trash2 className="size-3.5" />
                  <span>Удалить</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {!isLastStep ? (
                <button
                  key="modal-next-btn"
                  type="button"
                  onClick={handleNextStep}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-primary px-6 py-2.5 text-xs font-bold text-primary-foreground shadow-sm transition-opacity hover:opacity-92"
                >
                  <span>Далее</span>
                  <ArrowRight className="size-3.5" />
                </button>
              ) : (
                <button
                  key="modal-submit-btn"
                  type="submit"
                  disabled={loading}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-accent px-6 py-2.5 text-xs font-bold text-accent-foreground shadow-sm transition-opacity hover:opacity-92 disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      <span>Сохранение…</span>
                    </>
                  ) : (
                    <>
                      <Check className="size-3.5" />
                      <span>{isEdit ? 'Сохранить изменения' : 'Опубликовать метку'}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function PhotoDropzone({
  preview,
  era,
  onPick,
  onClear,
}: {
  preview: string | null;
  era: 'today' | 'history';
  onPick: (file: File | undefined) => void;
  onClear: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [draggingOver, setDraggingOver] = useState(false);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDraggingOver(true);
      }}
      onDragLeave={() => setDraggingOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDraggingOver(false);
        onPick(e.dataTransfer.files?.[0]);
      }}
      className={`relative overflow-hidden rounded-2xl border-2 border-dashed transition-colors ${
        draggingOver ? 'border-accent bg-accent/8' : 'border-border bg-background/70'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={(e) => onPick(e.target.files?.[0])}
        className="sr-only"
      />

      {preview ? (
        <div className="relative aspect-[16/9] w-full">
          <img
            src={preview}
            alt="Предпросмотр фотографии"
            className={`size-full object-cover ${
              era === 'history' ? 'sepia-[0.22] contrast-[0.98]' : ''
            }`}
          />
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/75 via-black/30 to-transparent p-3">
            <span className="rounded-full bg-black/55 px-2.5 py-1 font-mono text-[10px] font-semibold text-white backdrop-blur-sm">
              {era === 'history' ? 'Архивный слой' : 'Слой 2027'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="cursor-pointer rounded-full bg-white/92 px-3 py-1 text-xs font-bold text-foreground"
              >
                Заменить
              </button>
              <button
                type="button"
                onClick={onClear}
                aria-label="Удалить фото"
                className="grid size-8 cursor-pointer place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex w-full cursor-pointer flex-col items-center justify-center px-6 py-9 text-center"
        >
          <span className="mb-3 grid size-11 place-items-center rounded-2xl bg-muted text-foreground">
            <ImagePlus className="size-5" />
          </span>
          <span className="text-sm font-bold text-foreground">
            Перетащите фотографию сюда или нажмите для выбора
          </span>
          <span className="mt-1 font-mono text-[11px] text-muted-foreground">
            PNG, JPG или WebP · мгновенный предпросмотр
          </span>
        </button>
      )}
    </div>
  );
}
