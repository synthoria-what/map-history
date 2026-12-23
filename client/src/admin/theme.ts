import { defaultTheme, type RaThemeOptions } from 'react-admin';
import { createTheme } from '@mui/material/styles';

const themeOptions: RaThemeOptions = {
  ...defaultTheme,
  palette: {
    mode: 'light',
    primary: { main: '#236e40' },
    secondary: { main: '#5c564d' },
    success: { main: '#236e40' },
    error: { main: '#b3261e' },
    background: { default: '#f8f8f6', paper: '#fff' },
    text: { primary: '#1c1a17', secondary: '#63645f' },
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: '"Golos Text", "Segoe UI", Arial, sans-serif',
    h6: { fontWeight: 700 },
    button: { textTransform: 'none', fontWeight: 500 },
  },
  components: {
    ...defaultTheme.components,
    MuiPaper: {
      styleOverrides: {
        elevation1: {
          border: '1px solid #e6e6e3',
          boxShadow: '0 2px 6px rgba(28,26,23,.045)',
        },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { borderRadius: 8, minHeight: 36 } },
    },
    MuiTextField: { defaultProps: { variant: 'outlined', size: 'small' } },
    MuiTableCell: {
      styleOverrides: {
        root: { overflowWrap: 'anywhere', verticalAlign: 'middle', padding: '13px 15px' },
        head: { fontWeight: 600, fontSize: 13, backgroundColor: '#f4f4f2', whiteSpace: 'nowrap' },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: { '&.RaDatagrid-row:hover, &.MuiTableRow-hover:hover': { backgroundColor: '#f4f8f4' } },
      },
    },
  },
};

export const adminTheme = createTheme(themeOptions);
