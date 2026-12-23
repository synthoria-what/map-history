import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  MapPin,
  Music,
  Navigation,
  Palette,
  Share2,
  Sparkles,
  Tag,
  Theater,
  Wrench,
  X,
} from 'lucide-react';
import { useApp } from '@/context';
import { formatDate, formatTime, showToast } from '@/utils';
import { api, type AfishaEventDto } from '@/api';

const MONTH_NAMES_NOM = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
] as const;

const CATEGORIES = [
  { value: 'all', label: 'Все' },
  { value: 'theatre', label: 'Театр' },
  { value: 'exhibitions', label: 'Выставки' },
  { value: 'music', label: 'Музыка' },
  { value: 'festivals', label: 'Фестивали' },
  { value: 'workshops', label: 'Мастер-классы' },
  { value: 'tours', label: 'Экскурсии' },
  { value: 'other', label: 'Другое' },
];

const CATEGORY_LABELS: Record<string, string> = {
  theatre: 'Театр',
  music: 'Музыка',
  exhibitions: 'Выставки',
  festivals: 'Фестивали',
  workshops: 'Мастер-классы',
  tours: 'Экскурсии',
  other: 'Другое',
};

function monthKeyFor(dateStr: string): string | null {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function monthLabelFor(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return `${MONTH_NAMES_NOM[(m - 1) % 12]} ${y}`;
}

function formatEventDateTime(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  return `${formatDate(dateStr)} ${d.getFullYear()} · ${formatTime(dateStr)}`;
}

function formatEventFullDate(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  const formatted = d.toLocaleDateString('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function CategoryGlyph({ category, className = 'size-8 text-accent/80' }: { category: string; className?: string }) {
  switch (category) {
    case 'music':
      return <Music className={className} aria-hidden="true" />;
    case 'exhibitions':
      return <Palette className={className} aria-hidden="true" />;
    case 'theatre':
      return <Theater className={className} aria-hidden="true" />;
    case 'workshops':
      return <Wrench className={className} aria-hidden="true" />;
    case 'festivals':
      return <Sparkles className={className} aria-hidden="true" />;
    case 'tours':
      return <Compass className={className} aria-hidden="true" />;
    default:
      return <Calendar className={className} aria-hidden="true" />;
  }
}

export function AfishaPage() {
  const [monthIndex, setMonthIndex] = useState(0);
  const [category, setCategory] = useState('all');
  const [events, setEvents] = useState<AfishaEventDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState<AfishaEventDto | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { places, showPlaceOnMap } = useApp();

  useEffect(() => {
    void api.afisha.list().then((res) => {
      if (res.ok) setEvents(res.data);
      setLoading(false);
    });
  }, []);

  // Open event modal automatically when ?event=<id> is in URL
  useEffect(() => {
    const eventParam = searchParams.get('event');
    if (!eventParam || events.length === 0) return;
    const match = events.find((e) => e.id === eventParam || String(e.dbId) === eventParam);
    if (match) setSelectedEvent(match);
  }, [searchParams, events]);

  const openEvent = useCallback(
    (event: AfishaEventDto) => {
      setSelectedEvent(event);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('event', event.id);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const closeEvent = useCallback(() => {
    setSelectedEvent(null);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('event');
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  // Close modal on Escape key
  useEffect(() => {
    if (!selectedEvent) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeEvent();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedEvent, closeEvent]);

  const linkedPlace = useMemo(
    () => (selectedEvent?.placeId ? places.find((p) => p.id === selectedEvent.placeId) ?? null : null),
    [selectedEvent, places],
  );

  // Build month options dynamically from published events so new announcements
  // appear immediately regardless of year/month, starting with "Все месяцы".
  const monthOptions = useMemo(() => {
    const uniqueKeys = Array.from(
      new Set(events.map((e) => monthKeyFor(e.date)).filter((k): k is string => k !== null)),
    ).sort();
    return [
      { key: 'all', label: 'Все месяцы' },
      ...uniqueKeys.map((key) => ({ key, label: monthLabelFor(key) })),
    ];
  }, [events]);

  const safeMonthIndex = Math.min(monthIndex, Math.max(0, monthOptions.length - 1));
  const activeMonth = monthOptions[safeMonthIndex] ?? { key: 'all', label: 'Все месяцы' };

  const filtered = useMemo(() => {
    return events.filter((e) => {
      if (activeMonth.key !== 'all' && monthKeyFor(e.date) !== activeMonth.key) return false;
      if (category !== 'all' && e.category !== category) return false;
      return true;
    });
  }, [events, activeMonth.key, category]);

  const handleShareEvent = async (event: AfishaEventDto) => {
    const url = `${window.location.origin}/afisha?event=${encodeURIComponent(event.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Ссылка на объявление скопирована');
    } catch {
      showToast('Скопируйте ссылку из адресной строки');
    }
  };

  return (
    <main id="main-content" className="page-view">
      <div className="page-container">
        <header className="page-header">
          <h1 className="page-title">Культурная афиша</h1>
          <p className="page-subtitle">
            Открывайте события, спектакли, выставки и городские прогулки Челябинска 2027 — нажмите
            на любую карточку, чтобы прочитать полную программу
          </p>
        </header>

        <div className="afisha-controls">
          <div className="month-selector">
            <button
              type="button"
              className="month-nav-btn"
              aria-label="Предыдущий период"
              disabled={safeMonthIndex === 0}
              onClick={() => setMonthIndex((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
            <span className="month-label tabular-nums">{activeMonth.label}</span>
            <button
              type="button"
              className="month-nav-btn"
              aria-label="Следующий период"
              disabled={safeMonthIndex >= monthOptions.length - 1}
              onClick={() => setMonthIndex((i) => Math.min(monthOptions.length - 1, i + 1))}
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="filter-row" role="group" aria-label="Фильтр событий по категориям">
            {CATEGORIES.map((c) => (
              <button
                key={c.value}
                type="button"
                aria-pressed={category === c.value}
                className={`filter-pill ${category === c.value ? 'active' : ''}`}
                onClick={() => setCategory(c.value)}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="paper-card mx-auto max-w-lg py-12 text-center">
            <p className="font-display text-2xl font-semibold text-foreground">Загрузка афиши…</p>
          </div>
        ) : events.length === 0 ? (
          <div className="paper-card mx-auto max-w-lg py-12 text-center">
            <p className="font-display text-2xl font-semibold text-foreground">
              Афиша скоро пополнится
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Опубликованные в панели администратора объявления появятся здесь автоматически.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="paper-card mx-auto max-w-lg py-12 text-center">
            <p className="font-display text-2xl font-semibold text-foreground">
              В этой подборке событий пока нет
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Выберите другой месяц или сбросьте фильтр, чтобы увидеть всю программу.
            </p>
            <button
              type="button"
              className="btn-secondary mt-5"
              onClick={() => {
                setCategory('all');
                setMonthIndex(0);
              }}
            >
              Показать все события
            </button>
          </div>
        ) : (
          <div className="events-grid">
            {filtered.map((e) => (
              <article
                key={e.id}
                role="button"
                tabIndex={0}
                onClick={() => openEvent(e)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault();
                    openEvent(e);
                  }
                }}
                aria-label={`Открыть объявление: ${e.title}`}
                className="event-card cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <div className="event-image-wrap">
                  {e.image ? (
                    <img
                      src={e.image}
                      alt={e.title}
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center bg-background/75">
                      <span className="grid size-16 place-items-center rounded-2xl border border-border bg-card shadow-xs">
                        <CategoryGlyph category={e.category} />
                      </span>
                    </div>
                  )}
                  <span className="event-category-badge">
                    {CATEGORY_LABELS[e.category] || e.categoryName || e.category}
                  </span>
                </div>

                <div className="event-card-content">
                  <div className="event-card-datetime tabular-nums">
                    {formatEventDateTime(e.date)}
                  </div>
                  <h2 className="event-card-title">{e.title}</h2>
                  {e.venue && (
                    <div className="event-card-venue">
                      <MapPin className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden="true" />
                      <span>{e.venue}</span>
                    </div>
                  )}
                  {e.description && <p className="event-card-desc">{e.description}</p>}
                  <div className="event-card-footer">
                    <span className="event-price tabular-nums">{e.price || 'Вход свободный'}</span>
                    <div className="flex items-center gap-3">
                      {e.placeId && (
                        <button
                          type="button"
                          className="event-map-link"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            showPlaceOnMap(e.placeId!);
                          }}
                        >
                          На карте
                        </button>
                      )}
                      <button
                        type="button"
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          openEvent(e);
                        }}
                      >
                        <span>Подробнее</span>
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Event Detail Modal */}
      {selectedEvent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="afisha-modal-title"
          className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-5"
        >
          <div
            aria-hidden="true"
            onClick={closeEvent}
            className="absolute inset-0 bg-primary/55 backdrop-blur-[2px]"
          />

          <div
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 flex max-h-[92dvh] w-full max-w-[680px] flex-col overflow-hidden rounded-3xl border border-border bg-card text-foreground shadow-2xl"
          >
            {/* Cover / Header Banner */}
            <div className="relative shrink-0">
              {selectedEvent.image ? (
                <div className="aspect-[16/9] max-h-[280px] w-full overflow-hidden border-b border-border bg-muted">
                  <img
                    src={selectedEvent.image}
                    alt={selectedEvent.title}
                    className="size-full object-cover"
                  />
                </div>
              ) : (
                <div className="flex h-36 w-full items-center justify-center border-b border-border bg-background/85">
                  <span className="grid size-16 place-items-center rounded-2xl border border-border bg-card shadow-xs">
                    <CategoryGlyph category={selectedEvent.category} className="size-8 text-accent" />
                  </span>
                </div>
              )}

              <span className="event-category-badge">
                {CATEGORY_LABELS[selectedEvent.category] ||
                  selectedEvent.categoryName ||
                  selectedEvent.category}
              </span>

              <button
                type="button"
                onClick={closeEvent}
                aria-label="Закрыть объявление"
                className="absolute top-3 right-3 grid size-10 cursor-pointer place-items-center rounded-full border border-border bg-card/95 text-foreground shadow-sm transition-colors hover:border-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7">
              <h2
                id="afisha-modal-title"
                className="font-display text-3xl leading-[1.12] font-semibold tracking-tight text-foreground sm:text-4xl"
              >
                {selectedEvent.title}
              </h2>

              {/* Structured Info Chips */}
              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="flex items-start gap-2.5 rounded-2xl border border-border bg-background/80 p-3">
                  <Calendar className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                      Дата и время
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-foreground">
                      {formatEventFullDate(selectedEvent.date)}
                    </div>
                    <div className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground">
                      <Clock className="size-3" aria-hidden="true" />
                      <span>Начало в {formatTime(selectedEvent.date)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 rounded-2xl border border-border bg-background/80 p-3">
                  <Tag className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                      Стоимость
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-foreground">
                      {selectedEvent.price || 'Вход свободный'}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {CATEGORY_LABELS[selectedEvent.category] || selectedEvent.category}
                    </div>
                  </div>
                </div>
              </div>

              {(selectedEvent.venue || linkedPlace) && (
                <div className="mt-2.5 flex items-start gap-2.5 rounded-2xl border border-border bg-background/80 p-3">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                      Место проведения
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-foreground">
                      {selectedEvent.venue || linkedPlace?.title}
                    </div>
                    {linkedPlace?.address && (
                      <div className="text-xs text-muted-foreground">{linkedPlace.address}</div>
                    )}
                  </div>
                </div>
              )}

              {/* Full Program Description */}
              <div className="mt-5">
                <div className="font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                  О событии
                </div>
                <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-foreground/90">
                  {selectedEvent.description?.trim()
                    ? selectedEvent.description
                    : 'Подробная программа события уточняется на площадке проведения.'}
                </p>
              </div>
            </div>

            {/* Sticky Modal Footer */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-border bg-background/85 px-5 py-3.5 sm:px-7">
              <div className="flex flex-wrap items-center gap-2">
                {selectedEvent.placeId && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const id = selectedEvent.placeId!;
                        closeEvent();
                        showPlaceOnMap(id);
                      }}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90"
                    >
                      <MapPin className="size-3.5" aria-hidden="true" />
                      <span>Показать на карте</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const id = selectedEvent.placeId!;
                        closeEvent();
                        navigate(`/map?place=${encodeURIComponent(id)}&routeFromMe=1`);
                      }}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 text-xs font-bold text-foreground transition-colors hover:border-foreground"
                    >
                      <Navigation className="size-3.5 text-accent" aria-hidden="true" />
                      <span>Маршрут от меня</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => void handleShareEvent(selectedEvent)}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2.5 text-xs font-semibold text-foreground transition-colors hover:border-foreground"
                >
                  <Share2 className="size-3.5" aria-hidden="true" />
                  <span>Поделиться</span>
                </button>
              </div>

              <button
                type="button"
                onClick={closeEvent}
                className="inline-flex min-h-[44px] cursor-pointer items-center rounded-full border border-border bg-background px-4 py-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
              >
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
