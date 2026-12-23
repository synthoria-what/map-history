import { useEffect } from 'react';
import { Clock, Compass, MapPin, MapPinPlus, Navigation, Route as RouteIcon, X } from 'lucide-react';

interface MapGuideModalProps {
  open: boolean;
  onClose: () => void;
}

const GUIDE_ITEMS = [
  {
    icon: MapPin,
    title: 'Поиск и карточки мест',
    desc: 'Выбирайте культурные точки в списке слева или кликайте по иконкам на карте. Используйте фильтры по категориям и кнопку «Читать историю» для архивной справки.',
  },
  {
    icon: Clock,
    title: 'Две эпохи города',
    desc: 'Переключатель внизу экрана («Сегодня · 2027» ↔ «Что было раньше») меняет описания и фотографии мест между современным обликом и историческим архивом.',
  },
  {
    icon: Navigation,
    title: 'Маршрут от вашего местоположения',
    desc: 'Откройте карточку любой метки и нажмите «Маршрут от меня» — карта определит вашу геопозицию и проложит пеший или автомобильный путь по улицам.',
  },
  {
    icon: RouteIcon,
    title: 'Готовые культурные маршруты',
    desc: 'В нижней части левой панели собраны готовые подборки прогулок с остановками, длительностью и линией маршрута на карте.',
  },
  {
    icon: MapPinPlus,
    title: 'Добавление своих меток',
    desc: 'Авторизованные пользователи могут поставить новую метку кликом по карте или кнопкой «Метка» в верхнем меню.',
  },
] as const;

export function MapGuideModal({ open, onClose }: MapGuideModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-guide-title"
      className="fixed inset-0 z-[95] flex items-center justify-center p-3 sm:p-5"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-primary/55 backdrop-blur-[2px]"
      />

      <div
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 flex max-h-[90dvh] w-full max-w-[600px] flex-col overflow-hidden rounded-3xl border border-border bg-card text-foreground shadow-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border bg-background/80 px-5 py-4 sm:px-7">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-accent/10 px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-accent uppercase">
              <Compass className="size-3" aria-hidden="true" />
              <span>Краткая инструкция</span>
            </div>
            <h2
              id="map-guide-title"
              className="mt-1.5 font-display text-2xl font-semibold text-foreground sm:text-3xl"
            >
              Как пользоваться картой
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть инструкцию"
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-border bg-card text-foreground transition-colors hover:border-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7">
          <div className="flex flex-col gap-3">
            {GUIDE_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex items-start gap-3.5 rounded-2xl border border-border bg-background/75 p-3.5"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-card text-accent">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-foreground">{item.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-background/85 px-5 py-3.5 sm:px-7">
          <span className="text-xs text-muted-foreground">
            Инструкцию можно открыть снова в панели со списком меток.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary px-6 py-2.5 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90"
          >
            Понятно, к карте
          </button>
        </div>
      </div>
    </div>
  );
}
