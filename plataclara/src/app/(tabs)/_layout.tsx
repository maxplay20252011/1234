import React from 'react';
import type { ColorValue } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/core/AppContext';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export default function TabsLayout() {
  const { palette } = useApp();
  const tab = (title: string, icon: IconName, iconOn: IconName) => ({
    title,
    tabBarIcon: ({ focused, color }: { focused: boolean; color: ColorValue }) => <Ionicons name={focused ? iconOn : icon} size={24} color={String(color)} />,
  });
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: palette.bg },
        headerTitleStyle: { color: palette.text, fontWeight: '800', fontSize: 22 },
        headerShadowVisible: false,
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.muted,
        tabBarStyle: { backgroundColor: palette.card, borderTopColor: palette.border, height: 64, paddingBottom: 8, paddingTop: 6 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        sceneStyle: { backgroundColor: palette.bg },
      }}
    >
      <Tabs.Screen name="inicio" options={{ ...tab('Inicio', 'home-outline', 'home'), headerShown: false }} />
      <Tabs.Screen name="gastos" options={{ ...tab('Gastos', 'wallet-outline', 'wallet'), title: 'Gastos' }} />
      <Tabs.Screen name="ahorro" options={{ ...tab('Ahorro', 'leaf-outline', 'leaf'), title: 'Ahorro' }} />
      <Tabs.Screen name="vencimientos" options={{ ...tab('Vencimientos', 'calendar-outline', 'calendar'), title: 'Vencimientos' }} />
      <Tabs.Screen name="mas" options={{ ...tab('Más', 'ellipsis-horizontal-circle-outline', 'ellipsis-horizontal-circle'), title: 'Más' }} />
    </Tabs>
  );
}
