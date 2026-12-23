import { CreateButton } from 'react-admin';
import { Box, Paper, Typography } from '@mui/material';
import { Inbox } from 'lucide-react';

interface AdminEmptyProps {
  title: string;
  description: string;
  canCreate?: boolean;
  createLabel?: string;
}

export function AdminEmpty({
  title,
  description,
  canCreate = false,
  createLabel = 'Создать запись',
}: AdminEmptyProps) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', py: 6, px: 2 }}>
      <Paper
        elevation={1}
        sx={{
          maxWidth: 480,
          width: '100%',
          p: 4,
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 1.5,
          borderRadius: 3,
        }}
      >
        <Box
          sx={{
            width: 56,
            height: 56,
            borderRadius: '16px',
            bgcolor: '#eaf3ea',
            color: '#236e40',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <Inbox size={28} />
        </Box>
        <Typography variant="h6" sx={{ fontWeight: 700, color: '#0f172a' }}>
          {title}
        </Typography>
        <Typography variant="body2" sx={{ color: '#64748b', lineHeight: 1.55 }}>
          {description}
        </Typography>
        {canCreate && (
          <Box sx={{ mt: 1 }}>
            <CreateButton label={createLabel} variant="contained" />
          </Box>
        )}
      </Paper>
    </Box>
  );
}
