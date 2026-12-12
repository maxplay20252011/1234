import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import type { Db } from './db/types';
import { getProfile, getSettings, listPaymentMethods, type Profile, type SettingKey } from './db/repos';
import { DARK, LIGHT, type Palette } from './theme';
import { formatMoney, type Currency } from './money';
import { loadCatalogs, type Catalogs } from './data/registry';
import { DbFxProvider, type FxRateProvider } from './fx/provider';

export interface AppState {
  db: Db;
  settings: Record<SettingKey, string>;
  profile: Profile | null;
  catalogs: Catalogs;
  fx: FxRateProvider;
  palette: Palette;
  isDark: boolean;
  baseCurrency: Currency;
  hasPaymentMethods: boolean;
  /** Vuelve a leer ajustes y perfil de la base. */
  refresh: () => Promise<void>;
  fmt: (minor: number, currency?: Currency) => string;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ db, children }: { db: Db; children: React.ReactNode }) {
  const scheme = useColorScheme();
  const [settings, setSettings] = useState<Record<SettingKey, string> | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [hasPm, setHasPm] = useState(false);
  const catalogs = useMemo(() => loadCatalogs(), []);
  const fx = useMemo(() => new DbFxProvider(db), [db]);

  const refresh = useCallback(async () => {
    const [s, p, pms] = await Promise.all([getSettings(db), getProfile(db), listPaymentMethods(db)]);
    setSettings(s);
    setProfile(p);
    setHasPm(pms.length > 0);
  }, [db]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (!settings) return null;

  const isDark = settings.theme === 'dark' || (settings.theme === 'system' && scheme === 'dark');
  const baseCurrency = profile?.baseCurrency ?? 'ARS';
  const value: AppState = {
    db,
    settings,
    profile,
    catalogs,
    fx,
    palette: isDark ? DARK : LIGHT,
    isDark,
    baseCurrency,
    hasPaymentMethods: hasPm,
    refresh,
    fmt: (minor, currency = baseCurrency) => formatMoney(minor, currency),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp fuera de AppProvider');
  return v;
}
