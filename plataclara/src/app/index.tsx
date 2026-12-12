import { Redirect } from 'expo-router';
import { useApp } from '@/core/AppContext';

export default function Index() {
  const { settings } = useApp();
  return <Redirect href={settings.onboarded === '1' ? '/(tabs)/inicio' : '/onboarding'} />;
}
