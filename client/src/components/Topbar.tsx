import { memo, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Bookmark,
  Calendar,
  Compass,
  Heart,
  Home,
  Info,
  LogIn,
  LogOut,
  Map as MapIcon,
  MapPinPlus,
  Menu,
  Shield,
  X,
} from 'lucide-react';
import { useApp } from '@/context';
import { api } from '@/api';
import { showToast } from '@/utils';
import { prefetchMapPage } from '@/lib/prefetch';
import { fetchStaffAdminEntry } from '@/lib/adminConfig';

const NAV_ITEMS = [
  { id: 'home', path: '/', label: 'Главная', icon: Home },
  { id: 'map', path: '/map', label: 'Карта', icon: MapIcon },
  { id: 'afisha', path: '/afisha', label: 'Афиша', icon: Calendar },
  { id: 'routes', path: '/routes', label: 'Маршруты', icon: Compass },
  { id: 'favorites', path: '/favorites', label: 'Избранное', icon: Heart },
  { id: 'about', path: '/about', label: 'О нас', icon: Info },
];

export const Topbar = memo(function Topbar() {
  const { user, setUser, favorites, openAuthModal, openPlaceModal, navigateTo } = useApp();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  const activeId =
    location.pathname === '/'
      ? 'home'
      : location.pathname.startsWith('/map')
        ? 'map'
        : location.pathname.startsWith('/afisha')
          ? 'afisha'
          : location.pathname.startsWith('/routes')
            ? 'routes'
            : location.pathname.startsWith('/favorites')
              ? 'favorites'
              : location.pathname.startsWith('/about')
                ? 'about'
                : '';

  useEffect(() => {
    setMobileMenuOpen(false);
    setUserMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen && !userMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setUserMenuOpen(false);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [mobileMenuOpen, userMenuOpen]);

  const handleLogout = async () => {
    await api.auth.logout();
    setUser(null);
    setUserMenuOpen(false);
    setMobileMenuOpen(false);
    showToast('Вы вышли из системы');
    navigate('/');
  };

  const isStaff = user?.role === 'admin' || user?.role === 'moderator';
  const [staffAdminPath, setStaffAdminPath] = useState<string | null>(null);

  useEffect(() => {
    if (!isStaff) {
      setStaffAdminPath(null);
      return;
    }
    let active = true;
    void fetchStaffAdminEntry().then((cfg) => {
      if (active && cfg) setStaffAdminPath(cfg.path);
    });
    return () => {
      active = false;
    };
  }, [isStaff]);

  return (
    <header className="site-header-wrap">
      <div className="site-header">
        <a
          href="/"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            navigate('/');
          }}
        >
          <span className="brand-logo-box" aria-hidden="true">
            <img
              src={`${import.meta.env.BASE_URL}images/project-logo.jpg`}
              alt=""
              width={32}
              height={32}
              decoding="async"
              className="brand-logo-img"
            />
          </span>
          <span className="brand-copy">
            <span className="brand-text">Культурный Челябинск</span>
            <span className="brand-sub">Культурная столица · 2027</span>
          </span>
        </a>

        <nav className="header-nav" aria-label="Основная навигация">
          {NAV_ITEMS.map((item) => {
            const isActive = activeId === item.id;
            const showBadge = item.id === 'favorites' && favorites.length > 0;
            return (
              <a
                key={item.id}
                href={item.path}
                aria-current={isActive ? 'page' : undefined}
                className={`header-nav-link ${isActive ? 'is-active' : ''}`}
                onMouseEnter={item.id === 'map' ? prefetchMapPage : undefined}
                onFocus={item.id === 'map' ? prefetchMapPage : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(item.path);
                }}
              >
                <span>{item.label}</span>
                {showBadge && (
                  <span className={`header-nav-badge ${isActive ? 'is-active' : ''}`}>
                    {favorites.length}
                  </span>
                )}
              </a>
            );
          })}
        </nav>

        <div className="header-actions">
          <button
            type="button"
            className="header-pin-btn"
            onClick={() => openPlaceModal(null)}
            title="Поставить метку на карте"
            aria-label="Поставить метку на карте"
          >
            <MapPinPlus className="size-4 text-accent" aria-hidden="true" />
            <span className="header-pin-label">Метка</span>
          </button>

          {!user ? (
            <button
              type="button"
              className="header-auth-btn"
              onClick={() => openAuthModal('login')}
            >
              <LogIn className="size-4" aria-hidden="true" />
              <span>Войти</span>
            </button>
          ) : (
            <div ref={userMenuRef} className="header-user-group">
              <div className="user-dropdown">
                <button
                  type="button"
                  className="user-avatar"
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setUserMenuOpen((v) => !v)}
                >
                  <span className="user-avatar-dot" aria-hidden="true">
                    {user.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="max-w-[100px] truncate">{user.name}</span>
                </button>
                {userMenuOpen && (
                  <div className="user-dropdown-menu open" role="menu">
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setUserMenuOpen(false);
                        navigateTo('my-places');
                      }}
                    >
                      <Bookmark className="size-4 text-accent" aria-hidden="true" />
                      <span>Мои метки</span>
                    </button>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setUserMenuOpen(false);
                        navigateTo('favorites');
                      }}
                    >
                      <Heart className="size-4 text-accent" aria-hidden="true" />
                      <span>Избранное</span>
                    </button>
                    {isStaff && staffAdminPath && (
                      <a
                        href={staffAdminPath}
                        className="dropdown-item"
                        onClick={() => setUserMenuOpen(false)}
                      >
                        <Shield className="size-4 text-accent" aria-hidden="true" />
                        <span>Админка</span>
                      </a>
                    )}
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        void handleLogout();
                      }}
                    >
                      <LogOut className="size-4 text-muted-foreground" aria-hidden="true" />
                      <span>Выйти</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          <button
            type="button"
            className="header-burger"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileMenuOpen ? 'Закрыть меню' : 'Открыть меню'}
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            {mobileMenuOpen ? (
              <X className="size-5" aria-hidden="true" />
            ) : (
              <Menu className="size-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          id="mobile-nav-drawer"
          className="mobile-nav-drawer"
          aria-label="Мобильная навигация"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeId === item.id;
            const showBadge = item.id === 'favorites' && favorites.length > 0;
            return (
              <a
                key={item.id}
                href={item.path}
                aria-current={isActive ? 'page' : undefined}
                className={`mobile-nav-link ${isActive ? 'is-active' : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(item.path);
                }}
              >
                <span className="flex items-center gap-3">
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {showBadge && (
                  <span className={`header-nav-badge ${isActive ? 'is-active' : ''}`}>
                    {favorites.length}
                  </span>
                )}
              </a>
            );
          })}

          {user && (
            <a
              href="/my-places"
              className={`mobile-nav-link ${location.pathname === '/my-places' ? 'is-active' : ''}`}
              onClick={(e) => {
                e.preventDefault();
                navigate('/my-places');
              }}
            >
              <span className="flex items-center gap-3">
                <Bookmark className="size-4 shrink-0" aria-hidden="true" />
                <span>Мои метки</span>
              </span>
            </a>
          )}

          <div className="mobile-nav-divider" />

          <div className="mobile-nav-user-actions">
            <button
              type="button"
              className="mobile-nav-secondary"
              onClick={() => {
                setMobileMenuOpen(false);
                openPlaceModal(null);
              }}
            >
              Поставить метку на карте
            </button>

            {!user ? (
              <button
                type="button"
                className="mobile-nav-cta"
                onClick={() => {
                  setMobileMenuOpen(false);
                  openAuthModal('login');
                }}
              >
                Войти в аккаунт
              </button>
            ) : (
              <button
                type="button"
                className="mobile-nav-secondary"
                onClick={() => {
                  void handleLogout();
                }}
              >
                Выйти ({user.name})
              </button>
            )}
          </div>
        </nav>
      )}
    </header>
  );
});
