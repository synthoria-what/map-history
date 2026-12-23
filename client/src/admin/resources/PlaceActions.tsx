import { useState } from 'react';
import {
  EditButton,
  TopToolbar,
  useNotify,
  useRedirect,
  useRecordContext,
  useRefresh,
  useResourceContext,
} from 'react-admin';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField as MuiTextField,
} from '@mui/material';
import { adminHttpClient } from '../dataProvider';
import { getAdminApiBase } from '../../lib/adminConfig';

// Approve / reject a pending place. Works both inside a list row and on a show page.

export const ModerationButtons = ({ redirectToList = false }: { redirectToList?: boolean }) => {
  const record = useRecordContext();
  const notify = useNotify();
  const refresh = useRefresh();
  const redirect = useRedirect();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  if (!record) return null;

  const done = (message: string) => {
    notify(message, { type: 'success' });
    if (redirectToList) {
      redirect('list', 'queue');
    } else {
      refresh();
    }
  };

  const approve = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setBusy(true);
    try {
      await adminHttpClient(`${getAdminApiBase()}/queue/${record.id}/approve`, {
        method: 'POST',
      });
      done('Метка одобрена и опубликована на карте');
    } catch (err) {
      notify((err as Error).message || 'Ошибка', { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    if (!reason.trim()) return;
    setBusy(true);
    try {
      await adminHttpClient(`${getAdminApiBase()}/queue/${record.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      setRejectOpen(false);
      setReason('');
      done('Метка отклонена');
    } catch (err) {
      notify((err as Error).message || 'Ошибка', { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Stack direction="row" spacing={1} alignItems="center">
        <Button size="small" color="success" variant="contained" disabled={busy} onClick={approve}>
          Одобрить
        </Button>
        <Button
          size="small"
          color="error"
          variant="outlined"
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            setRejectOpen(true);
          }}
        >
          Отклонить
        </Button>
      </Stack>
      <Dialog
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        onClick={(e) => e.stopPropagation()}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Причина отклонения</DialogTitle>
        <DialogContent>
          <MuiTextField
            autoFocus
            multiline
            minRows={3}
            fullWidth
            margin="dense"
            placeholder="Автор увидит эту причину в разделе «Мои метки»"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRejectOpen(false)}>Отмена</Button>
          <Button color="error" disabled={busy || !reason.trim()} onClick={reject}>
            Отклонить
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

// Toolbar shown above a place card (queue item or any place on show page)
export const PlaceShowActions = () => {
  const record = useRecordContext();
  const resource = useResourceContext();
  const redirect = useRedirect();

  if (!record) return null;
  const pending = record.status === 'pending';

  return (
    <TopToolbar sx={{ width: '100%', alignItems: 'center', gap: 1 }}>
      <EditButton resource="places" record={record} label="Редактировать метку" />
      {pending && <ModerationButtons redirectToList />}
      <Button
        variant="outlined"
        size="small"
        onClick={() => redirect('list', resource || 'queue')}
        sx={{ ml: 'auto' }}
      >
        К списку
      </Button>
    </TopToolbar>
  );
};
