import { useEffect, useState } from 'react';
import {
  Layout, TitlePortal, useBasename, useCreatePath, useGetIdentity, useLogout,
  usePermissions, useStore, type LayoutProps,
} from 'react-admin';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useQuery } from 'react-query';
import {
  Button, ClickAwayListener, Dialog, DialogActions, DialogContent, DialogTitle,
  Drawer, Menu, MenuItem, TextField,
} from '@mui/material';
import {
  Bell, ChevronDown, House, Inbox, LogOut, Menu as MenuIcon,
  Search, Settings, UserRound, X,
} from 'lucide-react';
import { getAdminApiBase } from '../lib/adminConfig';
import { adminHttpClient } from './dataProvider';
import { sectionKeys, sections, useOverview, type SearchResult, type Section } from './overview';

function ProjectSearch() {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const { permissions } = usePermissions();
  const path = useCreatePath();
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 250);
    return () => clearTimeout(timer);
  }, [input]);
  const results = useQuery<SearchResult[]>(['admin-search', permissions, query], async () => {
    const { json } = await adminHttpClient(`${getAdminApiBase()}/search?q=${encodeURIComponent(query)}`);
    return json;
  }, { enabled: open && !!query && query === input.trim(), retry: false });

  return (
    <ClickAwayListener onClickAway={() => setOpen(false)}>
      <div className="adm-search" onKeyDown={event => {
        if (event.key === 'Escape') setOpen(false);
      }}>
        <Search size={20} />
        <input
          type="search" aria-label="Поиск по проекту" maxLength={100}
          placeholder="Поиск по проекту" value={input} onFocus={() => setOpen(true)}
          onChange={event => { setInput(event.target.value); setOpen(true); }}
        />
        {open && input.trim() && (
          <div className="adm-results" aria-live="polite">
            {query !== input.trim() || results.isLoading ? <p>Поиск…</p>
              : results.isError ? <p>Не удалось выполнить поиск</p>
              : !results.data?.length ? <p>Ничего не найдено</p>
              : results.data.map(({ resource, id, title }) => (
                <Link
                  key={resource + id} to={path({ resource, id, type: 'edit' })}
                  onClick={() => { setOpen(false); setInput(''); }}
                >
                  <small>{sections[resource].label}</small>{title}
                </Link>
              ))}
          </div>
        )}
      </div>
    </ClickAwayListener>
  );
}

function Preferences({ onClose }: { onClose: () => void }) {
  const { permissions } = usePermissions();
  const [section, setSection] = useStore<Section>('overview.section', 'afisha');
  const [rows, setRows] = useStore('overview.rows', 5);
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Настройки обзора</DialogTitle>
      <DialogContent>
        <TextField select fullWidth margin="normal" label="Начальная вкладка"
          value={permissions !== 'admin' && section === 'users' ? 'afisha' : section}
          onChange={event => setSection(event.target.value as Section)}>
          {sectionKeys.filter(key => key !== 'users' || permissions === 'admin').map(key => (
            <MenuItem value={key} key={key}>{sections[key].label}</MenuItem>
          ))}
        </TextField>
        <TextField select fullWidth margin="normal" label="Строк в таблице" value={rows}
          onChange={event => setRows(Number(event.target.value))}>
          {[5, 10, 25].map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}
        </TextField>
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Готово</Button></DialogActions>
    </Dialog>
  );
}

function Navigation({ close }: { close?: () => void }) {
  const base = useBasename();
  const { permissions } = usePermissions();
  const { data } = useOverview();
  const [settings, setSettings] = useState(false);
  return (
    <nav className="adm-nav" aria-label="Разделы панели">
      <Link to={base} className="adm-brand" onClick={close}>
        <img src={`${import.meta.env.BASE_URL}images/project-logo.jpg`} alt="" />
        <span>Культурный<br />Челябинск</span>
      </Link>
      {close && <button className="adm-close" aria-label="Закрыть меню" onClick={close}><X /></button>}
      <NavLink end to={base} onClick={close}><House />Обзор</NavLink>
      {sectionKeys.map(key => {
        if (key === 'users' && permissions !== 'admin') return null;
        const { label, icon: Icon } = sections[key];
        return <NavLink key={key} to={`${base}/${key}`} onClick={close}><Icon />{label}</NavLink>;
      })}
      <NavLink to={`${base}/queue`} onClick={close}>
        <Inbox />На проверке{!!data?.pending && <b>{data.pending}</b>}
      </NavLink>
      <hr />
      <button onClick={() => setSettings(true)}><Settings />Настройки</button>
      {settings && <Preferences onClose={() => { setSettings(false); close?.(); }} />}
    </nav>
  );
}

function Header() {
  const base = useBasename();
  const { pathname } = useLocation();
  const { data } = useOverview(true);
  const { data: identity } = useGetIdentity();
  const [drawer, setDrawer] = useState(false);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const logout = useLogout();
  const overview = pathname.replace(/\/$/, '') === base;
  const alerts = data?.pending ? `Ожидают проверки — ${data.pending}` : 'Очередь на проверку';
  return (
    <header className="adm-bar">
      <button className="adm-toggle" aria-label="Открыть меню" onClick={() => setDrawer(true)}><MenuIcon /></button>
      <Drawer open={drawer} onClose={() => setDrawer(false)}>
        <Navigation close={() => setDrawer(false)} />
      </Drawer>
      <div className="adm-heading">
        {overview && <h1>Панель администратора</h1>}
        <TitlePortal component="h1" sx={{ display: overview ? 'none' : 'block' }} />
      </div>
      <ProjectSearch />
      <Link className="adm-alert" to={base + '/queue'} aria-label={alerts} title={alerts}>
        <Bell size={26} />{!!data?.pending && <i />}
      </Link>
      <button className="adm-profile" aria-label="Меню профиля" onClick={event => setMenu(event.currentTarget)}>
        <span><UserRound /></span><strong>{identity?.fullName}</strong><ChevronDown size={18} />
      </button>
      <Menu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)}>
        <MenuItem component="a" href="/">Открыть сайт</MenuItem>
        <MenuItem onClick={() => { setMenu(null); void logout(); }}><LogOut size={17} />&nbsp; Выйти</MenuItem>
      </Menu>
    </header>
  );
}

const Sidebar = () => <aside className="adm-side"><Navigation /></aside>;

export const AdminLayout = (props: LayoutProps) => (
  <Layout {...props} className="adm-layout" appBar={Header} sidebar={Sidebar} />
);
