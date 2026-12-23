import { useEffect, useState } from 'react';
import { motion, MotionConfig, useReducedMotion } from 'motion/react';
import { Loader2, Lock, Mail, User as UserIcon, X } from 'lucide-react';
import { api } from '@/api';
import type { User } from '@/types';

interface Props {
  type: 'login' | 'register' | null;
  onClose: () => void;
  onSuccess: (user: User) => void;
  onSwitch: (type: 'login' | 'register') => void;
}

export function LoginModal({ type, onClose, onSuccess, onSwitch }: Props) {
  const reduced = useReducedMotion();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!type) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [type, onClose]);

  if (!type) return null;

  const isLogin = type === 'login';

  const reset = () => {
    setName('');
    setEmail('');
    setPassword('');
    setError('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleSwitch = (next: 'login' | 'register') => {
    reset();
    onSwitch(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const result = isLogin
      ? await api.auth.login(email, password)
      : await api.auth.register(name, email, password);

    setLoading(false);

    if (result.ok) {
      const user = (result.data as { user?: User }).user;
      if (user) {
        reset();
        onSuccess(user);
      }
    } else {
      setError((result.data as { error?: string }).error || 'Сервер авторизации сейчас недоступен');
    }
  };

  return (
    <MotionConfig reducedMotion="user">
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isLogin ? 'Вход в аккаунт' : 'Регистрация аккаунта'}
      className="fixed inset-0 z-[90] flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        onClick={handleClose}
        className="absolute inset-0 bg-primary/55 backdrop-blur-sm"
      />
      <motion.div
        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
        animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: reduced ? 0 : 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-[430px] overflow-hidden rounded-3xl border border-border bg-card p-6 text-foreground shadow-2xl will-change-transform sm:p-7"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl border border-border bg-background p-1.5">
              <img
                src={`${import.meta.env.BASE_URL}images/project-logo.jpg`}
                alt=""
                className="size-full object-contain"
              />
            </span>
            <div>
              <div className="font-mono text-xs font-medium text-muted-foreground">
                Культурный Челябинск
              </div>
              <h2 className="font-display text-3xl leading-none font-semibold text-foreground">
                {isLogin ? 'Вход' : 'Регистрация'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Закрыть"
            className="grid size-10 cursor-pointer place-items-center rounded-full border border-border bg-background text-foreground transition-colors hover:border-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 rounded-full bg-muted p-1">
          <button
            type="button"
            onClick={() => handleSwitch('login')}
            className={`min-h-[38px] cursor-pointer rounded-full py-2 text-xs font-bold transition-colors ${
              isLogin
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Войти
          </button>
          <button
            type="button"
            onClick={() => handleSwitch('register')}
            className={`min-h-[38px] cursor-pointer rounded-full py-2 text-xs font-bold transition-colors ${
              !isLogin
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Создать аккаунт
          </button>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
          {isLogin
            ? 'Войдите в свой аккаунт, чтобы сохранять избранное и добавлять авторские метки на карту города.'
            : 'Создайте аккаунт горожанина, чтобы делиться архивными снимками и культурными точками Челябинска.'}
        </p>

        <form className="mt-5 flex flex-col gap-3" onSubmit={handleSubmit}>
          {!isLogin && (
            <div className="relative">
              <UserIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                placeholder="Ваше имя"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="min-h-[44px] w-full rounded-xl border border-border bg-background py-2.5 pr-3.5 pl-10 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35 sm:text-sm"
              />
            </div>
          )}

          <div className="relative">
            <Mail className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="min-h-[44px] w-full rounded-xl border border-border bg-background py-2.5 pr-3.5 pl-10 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35 sm:text-sm"
            />
          </div>

          <div className="relative">
            <Lock className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="password"
              placeholder={isLogin ? 'Пароль' : 'Пароль (минимум 6 символов)'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={isLogin ? undefined : 6}
              className="min-h-[44px] w-full rounded-xl border border-border bg-background py-2.5 pr-3.5 pl-10 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35 sm:text-sm"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-accent/40 bg-accent/10 px-3.5 py-2.5 text-xs font-semibold text-accent">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-1 inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-primary py-3 text-sm font-bold text-primary-foreground shadow-sm transition-opacity hover:opacity-92 disabled:opacity-55"
          >
            {loading && <Loader2 className="size-4 animate-spin" />}
            <span>
              {loading
                ? 'Загрузка…'
                : isLogin
                  ? 'Войти на портал'
                  : 'Зарегистрироваться'}
            </span>
          </button>
        </form>
      </motion.div>
    </div>
    </MotionConfig>
  );
}
