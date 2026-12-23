import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Compass,
  MapPin,
  Music,
  Palette,
  Sparkles,
  Theater,
  Wrench,
} from 'lucide-react';
import { useApp } from '@/context';
import { formatDate, formatTime } from '@/utils';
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

function CategoryGlyph({ category }: { category: string }) {
  switch (category) {
    case 'music':
      return <Music className="size-8 text-accent/80" aria-hidden="true" />;
    case 'exhibitions':
      return <Palette className="size-8 text-accent/80" aria-hidden="true" />;
    case 'theatre':
      return <Theater className="size-8 text-accent/80" aria-hidden="true" />;
    case 'workshops':
      return <Wrench className="size-8 text-accent/80" aria-hidden="true" />;
    case 'festivals':
      return <Sparkles className="size-8 text-accent/80" aria-hidden="true" />;
    case 'tours':
      return <Compass className="size-8 text-accent/80" aria-hidden="true" />;
    default:
      return <Calendar className="size-8 text-accent/80" aria-hidden="true" />;
  }
}

export function AfishaPage() {
  const [monthIndex, setMonthIndex] = useState(0);
  const [category, setCategory] = useState('all');
  const [events, setEvents] = useState<AfishaEventDto[]>([]);
  const [loading, setLoading] = useState(true);
  const { showPlaceOnMap } = useApp();

  useEffect(() => {
    void api.afisha.list().then((res) => {
      if (res.ok) setEvents(res.data);
      setLoading(false);
    });
  }, []);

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

  return (
    <main id="main-content" className="page-view">
      <div className="page-container">
        <header className="page-header">
          <h1 className="page-title">Культурная афиша</h1>
          <p className="page-subtitle">
            Открывайте события, спектакли, выставки и городские прогулки Челябинска 2027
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
              onClick={() =>
                setMonthIndex((i) => Math.min(monthOptions.length - 1, i + 1))
              }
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
              <article key={e.id} className="event-card">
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
                    {e.placeId && (
                      <button
                        type="button"
                        className="event-map-link"
                        onClick={() => showPlaceOnMap(e.placeId!)}
                      >
                        Показать на карте
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
