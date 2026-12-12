import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Stack } from 'expo-router';
import { useApp } from '@/core/AppContext';
import { useLoad } from '@/core/hooks';
import { addCategory, deleteCategory, deleteRule, listCategories, listRules, updateCategory } from '@/core/db/repos';
import { Banner, Button, Card, Chip, ChipRow, Field, Loading, Row, Screen, SectionTitle, T } from '@/components/ui';

const ICONS = ['star-outline', 'barbell-outline', 'airplane-outline', 'gift-outline', 'car-outline', 'book-outline', 'musical-notes-outline', 'heart-outline'];

export default function Categorias() {
  const { db } = useApp();
  const { data, reload } = useLoad(async () => ({ categories: await listCategories(db), rules: await listRules(db) }));
  const [name, setName] = useState('');
  const [icon, setIcon] = useState(ICONS[0]);
  const [fixed, setFixed] = useState(false);

  if (!data) return <Screen><Loading /></Screen>;
  const catName = (id: string) => data.categories.find((c) => c.id === id)?.name ?? '—';

  async function add() {
    if (!name.trim()) return;
    await addCategory(db, { name: name.trim(), icon, kind: 'gasto', isFixed: fixed });
    setName('');
    reload();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Categorías' }} />
      <Banner icon="information-circle-outline">«Fijo» significa un gasto que se repite todos los meses (alquiler, servicios). Se usa para calcular cuánto te sobra.</Banner>
      <Card>
        {data.categories.map((c) => (
          <Row
            key={c.id}
            icon={c.icon}
            title={c.name}
            subtitle={`${c.kind === 'ingreso' ? 'Ingreso' : c.isFixed ? 'Gasto fijo' : 'Gasto variable'}${c.key.startsWith('cat_u_') ? ' · propia' : ''}`}
            onPress={
              c.kind === 'gasto'
                ? () => Alert.alert(c.name, 'Qué querés hacer', [
                    { text: c.isFixed ? 'Marcar como variable' : 'Marcar como fijo', onPress: async () => { await updateCategory(db, c.id, { name: c.name, isFixed: !c.isFixed }); reload(); } },
                    ...(c.id.startsWith('cat_u_') ? [{ text: 'Borrar', style: 'destructive' as const, onPress: async () => { await deleteCategory(db, c.id); reload(); } }] : []),
                    { text: 'Cerrar', style: 'cancel' as const },
                  ])
                : undefined
            }
          />
        ))}
      </Card>

      <SectionTitle>Nueva categoría</SectionTitle>
      <Card>
        <Field label="Nombre" value={name} onChangeText={setName} placeholder="Ej: Gimnasio" />
        <ChipRow>{ICONS.map((i) => <Chip key={i} label="" icon={i} selected={icon === i} onPress={() => setIcon(i)} />)}</ChipRow>
        <Chip label={fixed ? 'Gasto fijo' : 'Gasto variable'} selected={fixed} onPress={() => setFixed(!fixed)} />
        <Button title="Agregar" onPress={add} disabled={!name.trim()} />
      </Card>

      <SectionTitle>Reglas que aprendimos de vos</SectionTitle>
      {data.rules.length === 0 ? <T variant="small">Cuando corrijas la categoría de un gasto, te preguntamos si querés recordarla. Aparecen acá.</T> : null}
      {data.rules.map((r) => (
        <Card key={r.id}>
          <Row title={`«${r.pattern}»`} subtitle={`→ ${catName(r.categoryId)}`} right={<Button title="Quitar" variant="ghost" onPress={async () => { await deleteRule(db, r.id); reload(); }} />} />
        </Card>
      ))}
    </Screen>
  );
}
