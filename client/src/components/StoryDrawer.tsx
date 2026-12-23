import { useEffect } from 'react';
import {
  Calendar,
  Edit3,
  Heart,
  History,
  MapPin,
  Navigation,
  Sparkles,
  X,
} from 'lucide-react';
import type { Place } from '@/types';
import { useApp } from '@/context';
import { GradualBlur } from '@/components/effects/GradualBlur';
import { getCategoryLabel, getMarkerIcon } from '@/lib/markers';

interface StoryDrawerProps {
  place: Place | null;
  open: boolean;
  onClose: () => void;
  onRouteFromMe?: (place: Place) => void;
}

export function StoryDrawer({ place, open, onClose, onRouteFromMe }: StoryDrawerProps) {
  const {
    currentLayer,
    favorites,
    toggleFavorite,
    user,
    openPlaceModal,
  } = useApp();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !place) return null;

  const isHistory = currentLayer === 'history';
  const isFav = favorites.includes(place.id);
  const canEdit =
    !!user &&
    place.type === 'user' &&
    (place.userId === user.id || user.role === 'admin' || user.role === 'moderator');

  const hasTodayImg = !!place.images?.today;
  const hasHistoryImg = !!place.images?.history;
  const hasAnyImg = hasTodayImg || hasHistoryImg;
  const activeImgSrc = isHistory
    ? place.images?.history || place.images?.today || ''
    : place.images?.today || place.images?.history || '';
  const useSyntheticSepia = isHistory && !hasHistoryImg && hasTodayImg;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`История места: ${place.title}`}
      className="fixed inset-0 z-[75] flex justify-end"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-primary/52"
      />

      <aside className="relative z-10 flex h-full w-full max-w-[540px] flex-col overflow-hidden border-l border-border bg-background text-foreground shadow-2xl">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src={getMarkerIcon(place.category)}
              alt=""
              width={28}
              height={28}
              decoding="async"
              className="size-7 shrink-0"
            />
            <div className="min-w-0">
              <div className="truncate font-mono text-xs font-medium text-muted-foreground">
                {getCategoryLabel(place.category)}
              </div>
              <div className="truncate text-sm font-semibold text-foreground">
                {place.shortTitle || place.title}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onRouteFromMe && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRouteFromMe(place);
                }}
                title="Построить маршрут от меня"
                aria-label="Построить маршрут от меня"
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:border-foreground"
              >
                <Navigation className="size-3.5 text-accent" aria-hidden="true" />
                <span className="hidden sm:inline">Маршрут</span>
              </button>
            )}

            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  openPlaceModal(place);
                }}
                title="Редактировать метку"
                aria-label="Редактировать метку"
                className="inline-flex size-10 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:border-foreground"
              >
                <Edit3 className="size-4" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => toggleFavorite(place.id)}
              aria-label={isFav ? 'Убрать из избранного' : 'Добавить в избранное'}
              className={`inline-flex size-10 cursor-pointer items-center justify-center rounded-full border transition-colors ${
                isFav
                  ? 'border-accent bg-accent/10 text-accent'
                  : 'border-border bg-card text-foreground hover:border-foreground'
              }`}
            >
              <Heart
                className={`size-4 ${isFav ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть историю"
              className="inline-flex size-10 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:border-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="relative flex-1 overflow-y-auto px-5 pt-6 pb-16 sm:px-7">
          <div className="mb-2 flex items-center gap-1.5 font-mono text-xs font-medium text-muted-foreground">
            <MapPin className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
            <span>{place.address}</span>
          </div>

          <h2 className="font-display text-3xl leading-[1.08] font-semibold tracking-tight text-foreground sm:text-4xl">
            {place.title}
          </h2>

          <div className="mt-5">
            {hasAnyImg && activeImgSrc ? (
              <div className="aspect-[16/10] overflow-hidden rounded-2xl border border-border bg-muted">
                <img
                  key={`${place.id}-${currentLayer}`}
                  src={activeImgSrc}
                  alt={`${place.title} — ${isHistory ? 'архив' : 'сегодня'}`}
                  decoding="async"
                  style={
                    useSyntheticSepia
                      ? { filter: 'sepia(0.88) contrast(1.06) brightness(0.92)' }
                      : undefined
                  }
                  className="size-full object-cover"
                />
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-border bg-card p-6 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-primary px-3 py-1 font-mono text-xs font-semibold text-primary-foreground">
                    {place.history?.period || 'Хроника города'}
                  </span>
                  <img
                    src={getMarkerIcon(place.category)}
                    alt=""
                    className="size-10 opacity-90"
                  />
                </div>
                <div className="mt-7">
                  <div className="font-mono text-xs text-muted-foreground">
                    Архивный паспорт объекта
                  </div>
                  <div className="mt-1 font-display text-2xl font-semibold text-foreground">
                    {place.shortTitle || place.title}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3.5">
            <section
              className={`rounded-2xl border p-4 ${
                currentLayer === 'today'
                  ? 'border-foreground/40 bg-card shadow-xs'
                  : 'border-border bg-card'
              }`}
            >
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 text-foreground" aria-hidden="true" />
                <span className="font-mono text-xs font-bold text-foreground">
                  Сегодня · 2027
                </span>
              </div>

              {place.today?.event && (
                <div className="mt-2.5 inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground">
                  <Calendar className="size-3.5 text-accent" aria-hidden="true" />
                  <span>
                    {place.today.event.title}
                    {place.today.event.date ? ` · ${place.today.event.date}` : ''}
                    {place.today.event.time ? ` в ${place.today.event.time}` : ''}
                  </span>
                </div>
              )}

              <p className="mt-2.5 text-sm leading-relaxed text-foreground/90">
                {place.today?.desc ||
                  'Современное культурное пространство Челябинска — точка притяжения в год Культурной столицы 2027.'}
              </p>
            </section>

            <section
              className={`rounded-2xl border p-4 ${
                currentLayer === 'history'
                  ? 'border-accent/55 bg-card shadow-xs'
                  : 'border-border bg-card'
              }`}
            >
              <div className="flex items-center gap-2">
                <History className="size-4 text-accent" aria-hidden="true" />
                <span className="font-mono text-xs font-bold text-accent">
                  {place.history?.period
                    ? `Архив · ${place.history.period}`
                    : 'Что было раньше'}
                </span>
              </div>

              <p className="mt-2.5 text-sm leading-relaxed text-foreground/90">
                {place.history?.desc ||
                  'Историческая справка об этом месте пополняется краеведами и жителями города.'}
              </p>
            </section>
          </div>
        </div>

        <GradualBlur position="bottom" height="3.25rem" colorVar="var(--background)" />
      </aside>
    </div>
  );
}

export default StoryDrawer;
