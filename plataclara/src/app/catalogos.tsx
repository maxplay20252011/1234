import React from 'react';
import { Stack } from 'expo-router';
import { useApp } from '@/core/AppContext';
import { CATALOG_LABELS } from '@/core/data/registry';
import { catalogHealth, HEALTH_LABEL, type CatalogHealth } from '@/core/data/catalog';
import { formatShortDate, todayISO } from '@/core/dates';
import { Badge, Banner, Card, Screen, T } from '@/components/ui';
import type { Catalogs } from '@/core/data/registry';

const TONE: Record<CatalogHealth, 'good' | 'warn' | 'bad' | 'neutral'> = { verificado: 'good', sin_verificar: 'warn', vencido: 'bad', ejemplo: 'warn' };

export default function CatalogosScreen() {
  const { catalogs, palette } = useApp();
  const today = todayISO();
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Datos y fuentes' }} />
      <Banner tone="warn" icon="alert-circle-outline">Promos, tasas, tarifas y fechas viven en archivos versionados dentro de la app. Mientras figuren como «ejemplo» o «sin verificar» no los tomes como definitivos.</Banner>
      {(Object.keys(catalogs) as Array<keyof Catalogs>).map((k) => {
        const c = catalogs[k];
        const h = catalogHealth(c.meta, today);
        return (
          <Card key={k}>
            <T variant="h2">{CATALOG_LABELS[k]}</T>
            <Badge label={HEALTH_LABEL[h]} tone={TONE[h]} />
            <T variant="small">Versión {c.meta.dataVersion} · publicada {formatShortDate(c.meta.publishedAt)} · válida hasta {formatShortDate(c.meta.validTo)}</T>
            <T variant="small">{c.items.length} {c.items.length === 1 ? 'registro' : 'registros'} · Fuente: {c.meta.source.name}</T>
            <T variant="small">{c.meta.verifiedBy ? `Verificado por ${c.meta.verifiedBy}` : 'Nadie lo verificó contra la fuente oficial todavía.'}</T>
            {c.meta.note ? <T variant="small" color={palette.muted}>{c.meta.note}</T> : null}
          </Card>
        );
      })}
    </Screen>
  );
}
