import React, {createContext, useContext, useEffect, useState} from 'react';

export interface ThemeSettings {
  mode: 'light' | 'dark';
  primaryColor: string;
  backgroundColor: string;
  textColor: string;
  buttonColor: string;
  sidebarBgColor: string;
  sidebarTextColor: string;
}

const DEFAULT_THEME: ThemeSettings = {
  mode: 'light',
  primaryColor: '#0787F5',
  backgroundColor: '',
  textColor: '',
  buttonColor: '',
  sidebarBgColor: '',
  sidebarTextColor: '',
};

const STORAGE_KEY = 'guansa_maed_theme';

interface ThemeContextValue {
  theme: ThemeSettings;
  setMode: (mode: 'light' | 'dark') => void;
  toggleMode: () => void;
  updateThemeColors: (partial: Partial<ThemeSettings>) => void;
  resetTheme: () => void;
  applyServerTheme: (serverTheme?: Partial<ThemeSettings>) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(7, 135, 245, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const ThemeProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [theme, setTheme] = useState<ThemeSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return {...DEFAULT_THEME, ...JSON.parse(saved)};
    } catch {
      // ignore storage errors
    }
    return DEFAULT_THEME;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme.mode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    const primary = theme.primaryColor || '#0787F5';
    const btn = theme.buttonColor || primary;
    root.style.setProperty('--brand-primary', primary);
    root.style.setProperty('--brand-primary-soft', hexToRgba(primary, 0.12));
    root.style.setProperty('--brand-btn', btn);
    root.style.setProperty('--sidebar-bg', theme.sidebarBgColor || '');
    root.style.setProperty('--sidebar-text', theme.sidebarTextColor || '');

    if (theme.backgroundColor) {
      document.body.style.backgroundColor = theme.backgroundColor;
    } else {
      document.body.style.backgroundColor = '';
    }
    if (theme.textColor) {
      document.body.style.color = theme.textColor;
    } else {
      document.body.style.color = '';
    }

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(theme));
    } catch {
      // ignore
    }
  }, [theme]);

  const setMode = (mode: 'light' | 'dark') =>
    setTheme((prev) => ({...prev, mode}));

  const toggleMode = () =>
    setTheme((prev) => ({...prev, mode: prev.mode === 'dark' ? 'light' : 'dark'}));

  const updateThemeColors = (partial: Partial<ThemeSettings>) =>
    setTheme((prev) => ({...prev, ...partial}));

  const resetTheme = () => setTheme(DEFAULT_THEME);

  const applyServerTheme = (serverTheme?: Partial<ThemeSettings>) => {
    if (!serverTheme) return;
    setTheme((prev) => ({
      ...prev,
      primaryColor: serverTheme.primaryColor || prev.primaryColor,
      backgroundColor: serverTheme.backgroundColor ?? prev.backgroundColor,
      textColor: serverTheme.textColor ?? prev.textColor,
      buttonColor: serverTheme.buttonColor ?? prev.buttonColor,
      sidebarBgColor: serverTheme.sidebarBgColor ?? prev.sidebarBgColor,
      sidebarTextColor: serverTheme.sidebarTextColor ?? prev.sidebarTextColor,
    }));
  };

  return (
    <ThemeContext.Provider
      value={{theme, setMode, toggleMode, updateThemeColors, resetTheme, applyServerTheme}}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
