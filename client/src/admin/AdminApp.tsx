import { Admin, Resource } from 'react-admin';
import polyglotI18nProvider from 'ra-i18n-polyglot';
import baseRussianMessages from 'ra-language-russian';
import { CalendarDays, Inbox, MapPin, Route as RouteIcon, Users } from 'lucide-react';
import './admin.css';
import { authProvider } from './authProvider';
import { dataProvider } from './dataProvider';
import { UserList, UserCreate, UserEdit } from './resources/Users';
import { PlaceList, PlaceCreate, PlaceEdit, PlaceShow } from './resources/Places';
import { QueueList, QueueShow } from './resources/Queue';
import { AfishaList, AfishaCreate, AfishaEdit } from './resources/Afisha';
import { RouteList, RouteCreate, RouteEdit } from './resources/Routes';
import { adminTheme } from './theme';
import { AdminLayout } from './AdminLayout';
import { Dashboard } from './Dashboard';

const QueueIcon = () => <Inbox size={19} />;
const PlacesIcon = () => <MapPin size={19} />;
const UsersIcon = () => <Users size={19} />;
const AfishaIcon = () => <CalendarDays size={19} />;
const RoutesIcon = () => <RouteIcon size={19} />;

const baseRa = (baseRussianMessages as unknown as { ra?: Record<string, Record<string, unknown>> }).ra ?? {};

// Полная русская локализация поверх ra-language-russian + все ключи react-admin 4.16
// (включая ra.page.empty, ra.page.invite, ra.notification.*, ra.validation.*).
const russianMessages = {
  ...baseRussianMessages,
  resources: {
    queue: { name: 'Очередь на проверку |||| Очередь на проверку' },
    places: { name: 'Метка |||| Метки' },
    users: { name: 'Пользователь |||| Пользователи' },
    afisha: { name: 'Событие |||| Афиша' },
    routes: { name: 'Маршрут |||| Маршруты' },
  },
  ra: {
    ...baseRa,
    action: {
      ...(baseRa.action ?? {}),
      add_filter: 'Добавить фильтр',
      add: 'Создать',
      back: 'Назад',
      bulk_actions: 'Выбрано: %{smart_count}',
      cancel: 'Отмена',
      clear_array_input: 'Очистить список',
      clear_input_value: 'Очистить значение',
      clone: 'Копировать',
      close: 'Закрыть',
      close_menu: 'Свернуть меню',
      confirm: 'Подтвердить',
      create: 'Создать',
      create_item: 'Создать %{item}',
      delete: 'Удалить',
      edit: 'Редактировать',
      expand: 'Развернуть',
      export: 'Экспорт',
      list: 'Список',
      move_down: 'Ниже',
      move_up: 'Выше',
      open: 'Открыть',
      open_menu: 'Открыть меню',
      refresh: 'Обновить',
      remove: 'Убрать',
      remove_all_filters: 'Сбросить все фильтры',
      remove_filter: 'Убрать фильтр',
      save: 'Сохранить',
      search: 'Поиск',
      select_all: 'Выбрать все',
      select_columns: 'Столбцы',
      select_row: 'Выбрать строку',
      show: 'Просмотр',
      sort: 'Сортировать',
      toggle_theme: 'Сменить тему',
      undo: 'Отменить',
      unselect: 'Снять выделение',
      update: 'Обновить',
    },
    boolean: {
      ...(baseRa.boolean ?? {}),
      true: 'Да',
      false: 'Нет',
      null: '—',
    },
    page: {
      ...(baseRa.page ?? {}),
      create: 'Создать: %{name}',
      dashboard: 'Главная',
      edit: '%{name} #%{id}',
      empty: 'В разделе «%{name}» пока нет записей',
      error: 'Что-то пошло не так',
      invite: 'Хотите создать первую запись?',
      list: '%{name}',
      loading: 'Загрузка…',
      not_found: 'Страница не найдена',
      show: '%{name} #%{id}',
    },
    message: {
      ...(baseRa.message ?? {}),
      about: 'О проекте',
      are_you_sure: 'Вы уверены?',
      auth_error: 'Проверка учётных данных не удалась',
      bulk_delete_content:
        'Вы собираетесь удалить %{smart_count} запись |||| Вы собираетесь удалить %{smart_count} записей.',
      bulk_delete_title: 'Удалить %{smart_count} запись |||| Удалить %{smart_count} записей',
      bulk_update_content:
        'Обновить %{smart_count} запись |||| Обновить %{smart_count} записей?',
      bulk_update_title: 'Обновить %{smart_count} запись |||| Обновить %{smart_count} записей',
      clear_array_input: 'Очистить весь список?',
      delete_content: 'Вы уверены, что хотите удалить эту запись?',
      delete_title: 'Удалить %{name} #%{id}',
      details: 'Подробности',
      error: 'Произошла ошибка. Попробуйте обновить страницу.',
      invalid_form: 'Проверьте выделенные поля',
      loading: 'Загрузка…',
      no: 'Нет',
      not_found: 'Запись не найдена',
      unsaved_changes:
        'Есть несохранённые изменения. Если уйти сейчас, они будут потеряны.',
      yes: 'Да',
    },
    navigation: {
      ...(baseRa.navigation ?? {}),
      no_results: 'Ничего не найдено',
      no_more_results: 'Страница %{page} вне диапазона. Вернитесь на предыдущую.',
      page_out_of_boundaries: 'Страница %{page} вне диапазона',
      page_out_from_end: 'Это последняя страница',
      page_out_from_begin: 'Это первая страница',
      page_range_info: '%{offsetBegin}–%{offsetEnd} из %{total}',
      partial_page_range_info: '%{offsetBegin}–%{offsetEnd} из более чем %{offsetEnd}',
      current_page: 'Страница %{page}',
      page: 'Перейти на страницу %{page}',
      first: 'На первую страницу',
      last: 'На последнюю страницу',
      next: 'На следующую страницу',
      previous: 'На предыдущую страницу',
      page_rows_per_page: 'Строк на странице:',
      skip_nav: 'Перейти к содержимому',
    },
    notification: {
      ...(baseRa.notification ?? {}),
      updated: 'Запись обновлена |||| Обновлено записей: %{smart_count}',
      created: 'Запись создана',
      deleted: 'Запись удалена |||| Удалено записей: %{smart_count}',
      bad_item: 'Некорректные данные',
      item_doesnt_exist: 'Запись не найдена',
      http_error: 'Ошибка связи с сервером',
      data_provider_error: 'Ошибка загрузки данных',
      i18n_error: 'Ошибка загрузки локализации',
      canceled: 'Действие отменено',
      logged_out: 'Сессия завершена, выполните вход повторно',
      not_authorized: 'Нет прав для доступа к этому разделу',
    },
    validation: {
      ...(baseRa.validation ?? {}),
      required: 'Обязательное поле',
      minLength: 'Минимум символов: %{min}',
      maxLength: 'Максимум символов: %{max}',
      minValue: 'Минимальное значение: %{min}',
      maxValue: 'Максимальное значение: %{max}',
      number: 'Должно быть числом',
      email: 'Некорректный email',
      oneOf: 'Должно быть одним из: %{options}',
      regex: 'Неверный формат значения',
    },
    input: {
      ...(baseRa.input ?? {}),
      file: {
        upload_several: 'Перетащите файлы сюда или нажмите, чтобы выбрать',
        upload_single: 'Перетащите файл сюда или нажмите, чтобы выбрать',
      },
      password: { toggle_visible: 'Показать пароль', toggle_hidden: 'Скрыть пароль' },
      rich_text: { sanitize_source: 'Убрать HTML', sanitize_content: 'Очистить HTML' },
      search: { clear: 'Очистить поиск' },
      references: { all_missing: 'Связанные записи не найдены' },
    },
    sort: {
      sort_by: 'Сортировать по %{field} %{order}',
      ASC: 'по возрастанию',
      DESC: 'по убыванию',
    },
    auth: {
      ...(baseRa.auth ?? {}),
      auth_check_error: 'Выполните вход для продолжения',
      user_menu: 'Меню пользователя',
      username: 'Логин (Email)',
      password: 'Пароль',
      sign_in: 'Войти',
      sign_in_error: 'Неверный логин или пароль',
      logout: 'Выйти',
    },
  },
};

const i18nProvider = polyglotI18nProvider(() => russianMessages as never, 'ru');

export function AdminApp({ basename = '/admin' }: { basename?: string }) {
  return (
    <Admin
      basename={basename}
      layout={AdminLayout}
      dashboard={Dashboard}
      requireAuth
      disableTelemetry
      dataProvider={dataProvider}
      authProvider={authProvider}
      i18nProvider={i18nProvider}
      theme={adminTheme}
      title="Админка — Культурный Челябинск"
    >
      <Resource
        name="queue"
        list={QueueList}
        show={QueueShow}
        icon={QueueIcon}
        options={{ label: 'Очередь на проверку' }}
      />
      <Resource
        name="places"
        list={PlaceList}
        create={PlaceCreate}
        edit={PlaceEdit}
        show={PlaceShow}
        icon={PlacesIcon}
        options={{ label: 'Метки' }}
      />
      <Resource
        name="users"
        list={UserList}
        create={UserCreate}
        edit={UserEdit}
        icon={UsersIcon}
        options={{ label: 'Пользователи' }}
      />
      <Resource
        name="afisha"
        list={AfishaList}
        create={AfishaCreate}
        edit={AfishaEdit}
        icon={AfishaIcon}
        options={{ label: 'Афиша' }}
      />
      <Resource
        name="routes"
        list={RouteList}
        create={RouteCreate}
        edit={RouteEdit}
        icon={RoutesIcon}
        options={{ label: 'Маршруты' }}
      />
    </Admin>
  );
}
