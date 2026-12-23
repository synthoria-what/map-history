import { useState } from 'react';
import {
  Confirm, useCreatePath, useDelete, useGetList, useNotify, usePermissions,
  useRefresh, useStore, type RaRecord,
} from 'react-admin';
import { Link } from 'react-router-dom';
import {
  ArrowDown, ArrowUp, ChartNoAxesColumn, ChevronLeft, ChevronRight, ChevronsUpDown,
  Pencil, Plus, Trash2, TrendingDown, TrendingUp, UserPlus, type LucideIcon,
} from 'lucide-react';
import { apiUrl } from '../api';
import { categoryNames, statusNames } from './dataProvider';
import { AFISHA_CATEGORIES } from './resources/Afisha';
import { sectionKeys, sections, shortDate, useOverview, type Section } from './overview';

const roles: Record<string, string> = { admin: 'Администратор', moderator: 'Модератор', user: 'Пользователь' };
const changeLabels = {
  afisha: ['Добавлено событие', 'Обновлено событие'],
  places: ['Добавлена метка', 'Обновлена метка'],
  routes: ['Создан маршрут', 'Обновлён маршрут'],
  users: ['Зарегистрирован пользователь', 'Зарегистрирован пользователь'],
};

function Metric({ icon: Icon, label, count, previous, period }: {
  icon: LucideIcon; label: string; count?: number; previous?: number; period?: string;
}) {
  const delta = count !== undefined && previous !== undefined && previous > 0
    ? Math.round((count / previous - 1) * 100) : null;
  return (
    <div className="adm-card adm-metric">
      <span><Icon size={31} /></span>
      <div>{label}<strong>{count?.toLocaleString('ru-RU') ?? '—'}</strong></div>
      {delta !== null && <div className="adm-trend">
        <b className={delta < 0 ? 'negative' : ''}>
          {delta < 0 ? <TrendingDown size={16} /> : <TrendingUp size={16} />}
          {delta > 0 ? '+' : ''}{delta}%
        </b>
        <small>{period}</small>
      </div>}
    </div>
  );
}

function Stats() {
  const { data } = useOverview();
  const { permissions } = usePermissions();
  const accounts = data?.accounts;
  return (
    <div className="adm-metrics">
      {permissions === 'admin' ? <>
        <Metric icon={ChartNoAxesColumn} label="Входы сегодня" count={accounts?.sessions}
          previous={accounts?.yesterday} period="к вчерашнему дню" />
        <Metric icon={sections.users.icon} label="Пользователи" count={accounts?.userCount}
          previous={accounts && accounts.userCount - accounts.newUsers} period="за 7 дней" />
      </> : <>
        <Metric icon={sections.afisha.icon} label="События в афише" count={data?.eventCount} />
        <Metric icon={sections.places.icon} label="Одобренные метки" count={data?.placeCount} />
      </>}
      <Metric icon={sections.routes.icon} label="Активные маршруты" count={data?.routeCount} />
    </div>
  );
}

function RecordTitle({ resource, record }: { resource: Section; record: RaRecord }) {
  const path = useCreatePath();
  const Icon = sections[resource].icon;
  const image = record.image || record.images?.today || record.images?.history;
  return (
    <Link className="adm-record" to={path({ resource, type: 'edit', id: record.id })}>
      {image ? <img src={apiUrl(image)} alt="" /> : <span><Icon size={21} /></span>}
      {record.title || record.name}
    </Link>
  );
}

function ContentTable({ resource, rows }: { resource: Section; rows: number }) {
  const path = useCreatePath();
  const { permissions } = usePermissions();
  const notify = useNotify();
  const refresh = useRefresh();
  const [remove, { isLoading: deleting }] = useDelete();
  const [target, setTarget] = useState<RaRecord | null>(null);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ field: string; order: 'ASC' | 'DESC' }>({
    field: resource === 'afisha' || resource === 'routes' ? 'updatedAt' : 'created_at', order: 'DESC',
  });
  const { data = [], isLoading, isError, total } = useGetList(resource, {
    pagination: { page, perPage: rows }, sort, filter: {},
  });
  const isEvent = resource === 'afisha';
  const canDelete = resource === 'places' || (resource !== 'users' && permissions === 'admin');
  const header = (field: string, label: string) => {
    const active = sort.field === field;
    const Icon = !active ? ChevronsUpDown : sort.order === 'ASC' ? ArrowUp : ArrowDown;
    return (
      <th className={field === 'updatedAt' ? 'adm-updated' : undefined}
        aria-sort={!active ? 'none' : sort.order === 'ASC' ? 'ascending' : 'descending'}>
        <button onClick={() => {
          setPage(1);
          setSort({ field, order: active && sort.order === 'ASC' ? 'DESC' : 'ASC' });
        }}>{label}<Icon size={14} /></button>
      </th>
    );
  };
  const confirmDelete = () => {
    if (!target) return;
    remove(resource, { id: target.id, previousData: target }, {
      mutationMode: 'pessimistic',
      onSuccess: () => {
        if (page > 1 && data.length === 1) setPage(page - 1);
        setTarget(null);
        refresh();
        notify('Запись удалена', { type: 'success' });
      },
      onError: () => { setTarget(null); notify('Не удалось удалить запись', { type: 'error' }); },
    });
  };
  return (
    <>
      <div className="adm-table-title">
        <div><h3>{isEvent ? 'События (афиша)' : sections[resource].label}</h3>
          {total !== undefined && <small>Всего: {total}</small>}
        </div>
        <Link className="adm-primary" to={path({ resource, type: 'create' })}>
          <Plus size={20} />{sections[resource].action}
        </Link>
      </div>
      {isError ? <p role="alert">Не удалось загрузить список</p>
        : isLoading ? <p>Загрузка…</p>
        : !data.length ? <p className="adm-empty">Здесь пока нет записей</p>
        : <div className="adm-scroll">
          <table className="adm-table">
            <thead><tr>
              {resource === 'users' ? <th>Имя</th> : header('title', 'Название')}
              {resource === 'users' ? <><th>Эл. почта</th><th>Роль</th><th>Регистрация</th></>
                : resource === 'places' ? <><th>Категория</th><th>Статус</th><th>Адрес</th></>
                : <>
                  <th>{isEvent ? 'Категория' : 'Остановки'}</th><th>Статус</th>
                  {isEvent ? header('date', 'Дата проведения') : <th>Длительность</th>}
                  {header('updatedAt', 'Обновлено')}
                </>}
              <th>Действия</th>
            </tr></thead>
            <tbody>{data.map(record => (
              <tr key={record.id}>
                <td><RecordTitle resource={resource} record={record} /></td>
                {resource === 'users' ? <>
                  <td>{record.email}</td><td>{roles[record.role]}</td><td>{shortDate(record.created_at)}</td>
                </> : resource === 'places' ? <>
                  <td>{categoryNames[record.category] || record.category}</td>
                  <td><span className={`adm-tag ${record.status}`}>{statusNames[record.status]}</span></td>
                  <td>{record.address}</td>
                </> : <>
                  <td>{isEvent ? <span className={`adm-tag ${record.category}`}>
                    {AFISHA_CATEGORIES.find(entry => entry.id === record.category)?.name || record.category}
                  </span> : record.stops.length}</td>
                  <td><span className={`adm-tag ${record.status}`}>
                    {record.status === 'published' ? 'Опубликовано' : 'Черновик'}
                  </span></td>
                  <td>{isEvent ? shortDate(record.date) : record.duration || '—'}</td>
                  <td className="adm-updated"><time dateTime={record.updatedAt}>{shortDate(record.updatedAt)}</time></td>
                </>}
                <td><div className="adm-actions">
                  <Link to={path({ resource, type: 'edit', id: record.id })}
                    aria-label={`Редактировать — ${record.title || record.name}`} title="Редактировать"><Pencil /></Link>
                  {canDelete && <button aria-label={`Удалить — ${record.title}`} title="Удалить"
                    onClick={() => setTarget(record)}><Trash2 /></button>}
                </div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>}
      {(page > 1 || (total ?? 0) > rows) && <div className="adm-pages">
        <button aria-label="Предыдущая страница" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft /></button>
        {page} из {Math.ceil((total ?? 0) / rows)}
        <button aria-label="Следующая страница" disabled={page * rows >= (total ?? 0)} onClick={() => setPage(page + 1)}><ChevronRight /></button>
      </div>}
      <Confirm isOpen={!!target} loading={deleting} title="Удалить запись?"
        content={target?.title || ''} confirm="Удалить" cancel="Отмена"
        onConfirm={confirmDelete} onClose={() => setTarget(null)} />
    </>
  );
}

function Content() {
  const { permissions } = usePermissions();
  const [start] = useStore<Section>('overview.section', 'afisha');
  const [rows] = useStore('overview.rows', 5);
  const [tab, setTab] = useState<Section>(start);
  const active = tab === 'users' && permissions !== 'admin' ? 'afisha' : tab;
  return (
    <section className="adm-card adm-content">
      <h2>Управление контентом</h2>
      <div className="adm-tabs">
        {sectionKeys.map(key => {
          if (key === 'users' && permissions !== 'admin') return null;
          const { icon: Icon, label } = sections[key];
          return <button key={key} aria-pressed={key === active} onClick={() => setTab(key)}>
            <Icon />{label}
          </button>;
        })}
      </div>
      <ContentTable key={active + rows} resource={active} rows={rows} />
    </section>
  );
}

function Shortcuts() {
  const path = useCreatePath();
  const { permissions } = usePermissions();
  const { data, isError } = useOverview();
  return (
    <aside className="adm-tools">
      <section className="adm-card adm-quick">
        <h3>Быстрые действия</h3>
        {(['afisha', 'places', 'routes', 'users'] as const).map(key => {
          if (key === 'users' && permissions !== 'admin') return null;
          const Icon = key === 'users' ? UserPlus : key === 'afisha' ? Plus : sections[key].icon;
          return <Link key={key} to={path({ resource: key, type: 'create' })}>
            <Icon />{sections[key].action}
          </Link>;
        })}
      </section>
      <section className="adm-card adm-recent">
        <h3>Последние действия</h3>
        {isError && <p role="alert">Не удалось загрузить сводку</p>}
        {data?.changes.length === 0 && <p>Пока нет изменений</p>}
        {data?.changes.map(({ resource, id, title, createdAt, updatedAt }) => {
          const Icon = sections[resource].icon;
          return (
            <Link key={resource + id} to={path({ resource, type: 'edit', id })}>
              <Icon /><span>{changeLabels[resource][createdAt === updatedAt ? 0 : 1]} «{title}»</span>
              <time dateTime={updatedAt}>{shortDate(updatedAt)}</time>
            </Link>
          );
        })}
      </section>
    </aside>
  );
}

export function Dashboard() {
  const [start] = useStore('overview.section', 'afisha');
  return (
    <div className="adm-dashboard">
      <Stats />
      <div className="adm-columns">
        <Content key={start} />
        <Shortcuts />
      </div>
    </div>
  );
}
