import {
  DateField,
  Datagrid,
  EditButton,
  FunctionField,
  List,
  Show,
  SimpleShowLayout,
  TextField,
} from 'react-admin';
import { Chip } from '@mui/material';
import { categoryNames } from '../dataProvider';
import { AdminEmpty } from '../components/AdminEmpty';
import { ModerationButtons, PlaceShowActions } from './PlaceActions';
import { PlaceCardBody } from './PlaceCard';

export const QueueList = () => (
  <List
    sort={{ field: 'created_at', order: 'ASC' }}
    perPage={50}
    pagination={false}
    exporter={false}
    empty={
      <AdminEmpty
        title="Очередь модерации пуста"
        description="Все пользовательские метки уже проверены. Новые заявки от жителей города появятся здесь автоматически."
      />
    }
    title="Очередь на проверку"
  >
    <Datagrid rowClick="show" bulkActionButtons={false}>
      <TextField source="title" label="Название" />
      <TextField source="address" label="Адрес" />
      <FunctionField
        label="Категория"
        sortable={false}
        render={(r: { category?: string }) => (
          <Chip
            size="small"
            variant="outlined"
            label={categoryNames[r.category || ''] || r.category || '—'}
          />
        )}
      />
      <FunctionField
        label="Автор"
        sortable={false}
        render={(r: { authorName?: string; authorEmail?: string }) =>
          r.authorName ? `${r.authorName} (${r.authorEmail})` : r.authorEmail || '—'
        }
      />
      <DateField source="createdAt" label="Отправлена" showTime locales="ru-RU" sortable={false} />
      <EditButton resource="places" label="Редактировать" />
      <FunctionField label="Действия" sortable={false} render={() => <ModerationButtons />} />
    </Datagrid>
  </List>
);

export const QueueShow = () => (
  <Show
    title="Проверка метки"
    actions={<PlaceShowActions />}
    sx={{ '& .RaShow-card': { maxWidth: 1120, p: 3 } }}
  >
    <SimpleShowLayout>
      <PlaceCardBody />
    </SimpleShowLayout>
  </Show>
);
