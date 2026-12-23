import type { PropsWithChildren } from 'react';
import {
  Create,
  DateField,
  Datagrid,
  DeleteButton,
  Edit,
  FunctionField,
  List,
  NumberInput,
  SaveButton,
  SelectInput,
  Show,
  SimpleForm,
  SimpleShowLayout,
  TextField,
  TextInput,
  Toolbar,
  maxValue,
  minValue,
  required,
} from 'react-admin';
import { Box, Chip, Stack } from '@mui/material';
import { Map, Placemark, YMaps } from '@pbe/react-yandex-maps';
import { useFormContext, useWatch } from 'react-hook-form';
import type { LatLon } from '../../lib/routing';
import { AdminEmpty } from '../components/AdminEmpty';
import { PlaceCardBody } from './PlaceCard';
import { PlaceShowActions } from './PlaceActions';

const categoryNames: Record<string, string> = {
  theatre: 'Театр',
  family: 'Семья',
  walk: 'Прогулка',
  museum: 'Музей',
  park: 'Парк',
  restaurant: 'Кафе/Ресторан',
  other: 'Другое',
};
const categoryChoices = Object.entries(categoryNames).map(([id, name]) => ({ id, name }));

const cityCenter: LatLon = [55.1644, 61.4065];
const mapQuery = { apikey: import.meta.env.VITE_YANDEX_API_KEY || '', lang: 'ru_RU' as const };

const statusNames: Record<string, string> = {
  pending: 'На проверке',
  approved: 'Одобрена',
  rejected: 'Отклонена',
};
const statusChoices = Object.entries(statusNames).map(([id, name]) => ({ id, name }));

const statusColors: Record<string, 'warning' | 'success' | 'error' | 'default'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'error',
};

const categoryOf = (r: { category?: string }) => categoryNames[r.category || ''] || r.category || '—';
const authorOf = (r: { authorName?: string; authorEmail?: string }) =>
  r.authorName ? `${r.authorName} (${r.authorEmail})` : r.authorEmail || '—';

const placeFilters = [
  <TextInput
    key="title"
    source="title"
    label="Поиск"
    alwaysOn
    placeholder="Название, адрес или автор"
  />,
  <SelectInput
    key="category"
    source="category"
    label="Категория"
    choices={categoryChoices}
    alwaysOn
    emptyText="Все категории"
  />,
  <SelectInput
    key="status"
    source="status"
    label="Статус"
    choices={statusChoices}
    alwaysOn
    emptyText="Все статусы"
  />,
];

const PlaceEditToolbar = () => (
  <Toolbar sx={{ display: 'flex', justifyContent: 'space-between' }}>
    <SaveButton label="Сохранить изменения" />
    <DeleteButton mutationMode="pessimistic" label="Удалить метку" />
  </Toolbar>
);

export const PlaceList = () => (
  <List
    title="Метки"
    filters={placeFilters}
    sort={{ field: 'created_at', order: 'DESC' }}
    perPage={25}
    exporter={false}
    empty={
      <AdminEmpty
        title="Пользовательских меток пока нет"
        description="Когда жители города добавят новые культурные точки на карту, они появятся в этом списке."
        canCreate
        createLabel="Добавить метку"
      />
    }
  >
    <Datagrid rowClick="edit" bulkActionButtons={false}>
      <TextField source="title" label="Название" sortable={false} />
      <TextField source="address" label="Адрес" sortable={false} />
      <FunctionField
        label="Категория"
        sortable={false}
        render={(r: { category?: string }) => (
          <Chip size="small" variant="outlined" label={categoryOf(r)} />
        )}
      />
      <FunctionField label="Автор" sortable={false} render={authorOf} />
      <FunctionField
        label="Статус"
        sortable={false}
        render={(r: { status?: string }) => (
          <Chip
            size="small"
            label={statusNames[r.status || ''] || r.status || '—'}
            color={statusColors[r.status || ''] || 'default'}
            variant={r.status === 'approved' ? 'filled' : 'outlined'}
          />
        )}
      />
      <DateField source="createdAt" label="Создана" locales="ru-RU" showTime sortable={false} emptyText="—" />
      <DateField source="moderatedAt" label="Проверена" locales="ru-RU" showTime sortable={false} emptyText="—" />
    </Datagrid>
  </List>
);

function PlaceLocationMap() {
  const { setValue } = useFormContext();
  const [lat, lon] = useWatch({ name: ['lat', 'lon'] });
  const validLat = typeof lat === 'number' && Math.abs(lat) <= 90;
  const validLon = typeof lon === 'number' && Math.abs(lon) <= 180;
  const coords: LatLon | null = validLat && validLon ? [lat, lon] : null;

  return (
    <YMaps query={mapQuery}>
      <Map
        defaultState={{ center: coords ?? cityCenter, zoom: coords ? 16 : 12 }}
        width="100%"
        height="100%"
        onClick={(event: ymaps.IEvent) => {
          const point = event.get('coords') as LatLon | undefined;
          if (!point) return;
          setValue('lat', point[0], { shouldDirty: true, shouldValidate: true });
          setValue('lon', point[1], { shouldDirty: true, shouldValidate: true });
        }}
      >
        {coords && <Placemark geometry={coords} />}
      </Map>
    </YMaps>
  );
}

const PlaceFields = () => (
  <>
    <TextInput source="title" label="Название" validate={required()} fullWidth />
    <TextInput
      source="shortTitle"
      label="Короткое название (для карточки)"
      validate={required()}
      fullWidth
    />
    <TextInput source="address" label="Адрес" validate={required()} fullWidth />
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ width: '100%' }}>
      <NumberInput
        source="lat"
        label="Широта"
        validate={[required(), minValue(-90), maxValue(90)]}
        step="any"
        sx={{ flex: 1 }}
      />
      <NumberInput
        source="lon"
        label="Долгота"
        validate={[required(), minValue(-180), maxValue(180)]}
        step="any"
        sx={{ flex: 1 }}
      />
      <SelectInput
        source="category"
        label="Категория"
        choices={categoryChoices}
        validate={required()}
        sx={{ flex: 1 }}
      />
    </Stack>
    <TextInput source="descriptionToday" label="Описание — «Сегодня»" multiline fullWidth minRows={3} />
    <TextInput
      source="descriptionHistory"
      label="Описание — «Что было раньше»"
      multiline
      fullWidth
      minRows={3}
    />
  </>
);

function PlaceFormLayout({ children }: PropsWithChildren) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(380px, 500px) minmax(0, 1fr)' },
        gap: 3,
        width: '100%',
        alignItems: 'start',
      }}
    >
      <Stack sx={{ minWidth: 0 }}>{children}</Stack>
      <Box
        component="section"
        aria-label="Карта места"
        sx={{
          height: { xs: 320, lg: 480 },
          borderRadius: 2,
          overflow: 'hidden',
        }}
      >
        <PlaceLocationMap />
      </Box>
    </Box>
  );
}

export const PlaceCreate = () => (
  <Create title="Добавить метку на карту" redirect="list">
    <SimpleForm
      warnWhenUnsavedChanges
      toolbar={
        <Toolbar>
          <SaveButton label="Опубликовать метку" />
        </Toolbar>
      }
    >
      <PlaceFormLayout>
        <PlaceFields />
      </PlaceFormLayout>
    </SimpleForm>
  </Create>
);

export const PlaceEdit = () => (
  <Edit title="Редактирование метки" mutationMode="pessimistic" redirect="list">
    <SimpleForm warnWhenUnsavedChanges toolbar={<PlaceEditToolbar />}>
      <PlaceFormLayout>
        <PlaceFields />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ width: '100%' }}>
          <SelectInput
            source="status"
            label="Статус модерации"
            choices={statusChoices}
            sx={{ flex: 1 }}
          />
          <TextInput
            source="authorEmail"
            label="Автор"
            disabled
            helperText="Владелец метки на сайте"
            sx={{ flex: 1 }}
          />
        </Stack>
        <TextInput
          source="rejectReason"
          label="Причина отклонения"
          fullWidth
          helperText="Видна автору метки, если статус — «Отклонена»"
        />
      </PlaceFormLayout>
    </SimpleForm>
  </Edit>
);

export const PlaceShow = () => (
  <Show
    title="Карточка метки"
    actions={<PlaceShowActions />}
    sx={{ '& .RaShow-card': { maxWidth: 1120, p: 3 } }}
  >
    <SimpleShowLayout>
      <PlaceCardBody />
    </SimpleShowLayout>
  </Show>
);
