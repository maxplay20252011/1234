import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/core/AppContext';
import { FONT, RADIUS, SPACE } from '@/core/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
export { type IconName };

export function Icon({ name, size = 22, color }: { name: string; size?: number; color?: string }) {
  const { palette } = useApp();
  return <Ionicons name={name as IconName} size={size} color={color ?? palette.text} />;
}

export function Screen({ children, scroll = true, padded = true }: { children: React.ReactNode; scroll?: boolean; padded?: boolean }) {
  const { palette } = useApp();
  const inner = { padding: padded ? SPACE.lg : 0, paddingBottom: SPACE.xxl * 2, gap: SPACE.lg };
  return (
    <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: palette.bg }}>
      {scroll ? (
        <ScrollView contentContainerStyle={inner} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, inner]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function T({ children, variant = 'body', style, color, numberOfLines }: { children: React.ReactNode; variant?: 'hero' | 'title' | 'h2' | 'body' | 'small'; style?: StyleProp<TextStyle>; color?: string; numberOfLines?: number }) {
  const { palette } = useApp();
  const base: TextStyle = {
    hero: { fontSize: FONT.hero, fontWeight: '800' as const, letterSpacing: -1 },
    title: { fontSize: FONT.title, fontWeight: '800' as const },
    h2: { fontSize: FONT.h2, fontWeight: '700' as const },
    body: { fontSize: FONT.body, lineHeight: 24 },
    small: { fontSize: FONT.small, lineHeight: 20 },
  }[variant];
  return (
    <Text numberOfLines={numberOfLines} style={[{ color: color ?? (variant === 'small' ? palette.muted : palette.text) }, base, style]}>
      {children}
    </Text>
  );
}

export function Card({ children, style, onPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const { palette } = useApp();
  const s: ViewStyle = { backgroundColor: palette.card, borderRadius: RADIUS.lg, padding: SPACE.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: palette.border, gap: SPACE.sm };
  if (onPress) {
    return (
      <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s, style, pressed && { opacity: 0.85 }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[s, style]}>{children}</View>;
}

export function Button({ title, onPress, variant = 'primary', disabled, loading, icon }: { title: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; disabled?: boolean; loading?: boolean; icon?: string }) {
  const { palette } = useApp();
  const bg = { primary: palette.primary, secondary: palette.chip, ghost: 'transparent', danger: palette.dangerSoft }[variant];
  const fg = { primary: palette.onPrimary, secondary: palette.text, ghost: palette.primary, danger: palette.danger }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [{ backgroundColor: bg, borderRadius: RADIUS.pill, paddingVertical: 14, paddingHorizontal: SPACE.xl, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: SPACE.sm, minHeight: 52, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 }]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={20} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: FONT.body, fontWeight: '700' }}>{title}</Text>
    </Pressable>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  const { palette } = useApp();
  return (
    <View style={{ gap: SPACE.xs }}>
      <T variant="small" style={{ fontWeight: '600' }}>{label}</T>
      <TextInput
        placeholderTextColor={palette.muted}
        {...props}
        style={[{ backgroundColor: palette.card, color: palette.text, borderRadius: RADIUS.md, borderWidth: 1, borderColor: palette.border, paddingHorizontal: SPACE.lg, paddingVertical: 14, fontSize: FONT.body, minHeight: 52 }, props.style]}
      />
      {hint ? <T variant="small">{hint}</T> : null}
    </View>
  );
}

export function Chip({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress?: () => void; icon?: string }) {
  const { palette } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={{ backgroundColor: selected ? palette.primary : palette.chip, borderRadius: RADIUS.pill, paddingVertical: 8, paddingHorizontal: SPACE.md, flexDirection: 'row', alignItems: 'center', gap: 6 }}
    >
      {icon ? <Icon name={icon} size={16} color={selected ? palette.onPrimary : palette.text} /> : null}
      <Text style={{ color: selected ? palette.onPrimary : palette.text, fontSize: FONT.small, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm }}>{children}</View>;
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'good' | 'warn' | 'bad' }) {
  const { palette } = useApp();
  const map = { neutral: [palette.chip, palette.text], good: [palette.accentSoft, palette.accent], warn: [palette.warnSoft, palette.warn], bad: [palette.dangerSoft, palette.danger] } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: RADIUS.pill, paddingVertical: 3, paddingHorizontal: 10, alignSelf: 'flex-start' }}>
      <Text style={{ color: fg, fontSize: 12, fontWeight: '700' }}>{label}</Text>
    </View>
  );
}

export function Banner({ children, tone = 'info', icon }: { children: React.ReactNode; tone?: 'info' | 'warn' | 'good' | 'bad'; icon?: string }) {
  const { palette } = useApp();
  const map = { info: [palette.chip, palette.text], warn: [palette.warnSoft, palette.warn], good: [palette.accentSoft, palette.accent], bad: [palette.dangerSoft, palette.danger] } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: RADIUS.md, padding: SPACE.md, flexDirection: 'row', gap: SPACE.sm, alignItems: 'flex-start' }}>
      {icon ? <Icon name={icon} size={20} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: FONT.small, lineHeight: 20, flex: 1 }}>{children}</Text>
    </View>
  );
}

export function Row({ icon, title, subtitle, right, onPress }: { icon?: string; title: string; subtitle?: string; right?: React.ReactNode; onPress?: () => void }) {
  const { palette } = useApp();
  const content = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACE.md, paddingVertical: SPACE.sm }}>
      {icon ? (
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: palette.chip, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={20} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <T numberOfLines={1} style={{ fontWeight: '600' }}>{title}</T>
        {subtitle ? <T variant="small" numberOfLines={2}>{subtitle}</T> : null}
      </View>
      {right}
      {onPress ? <Icon name="chevron-forward" size={18} color={palette.muted} /> : null}
    </View>
  );
  return onPress ? <Pressable accessibilityRole="button" onPress={onPress}>{content}</Pressable> : content;
}

export function ProgressBar({ pct, tone }: { pct: number; tone?: 'good' | 'warn' | 'bad' }) {
  const { palette } = useApp();
  const color = tone === 'bad' ? palette.danger : tone === 'warn' ? palette.warn : palette.accent;
  return (
    <View style={{ height: 10, borderRadius: 5, backgroundColor: palette.chip, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(2, Math.min(100, pct))}%`, height: '100%', backgroundColor: color, borderRadius: 5 }} />
    </View>
  );
}

export function Segmented<V extends string>({ value, options, onChange }: { value: V; options: Array<{ value: V; label: string }>; onChange: (v: V) => void }) {
  const { palette } = useApp();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: palette.chip, borderRadius: RADIUS.pill, padding: 4 }}>
      {options.map((o) => (
        <Pressable key={o.value} accessibilityRole="button" accessibilityState={{ selected: o.value === value }} onPress={() => onChange(o.value)} style={{ flex: 1, paddingVertical: 10, borderRadius: RADIUS.pill, alignItems: 'center', backgroundColor: o.value === value ? palette.card : 'transparent' }}>
          <Text style={{ color: palette.text, fontWeight: o.value === value ? '700' : '500', fontSize: FONT.small }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Empty({ icon, title, text, action }: { icon: string; title: string; text: string; action?: React.ReactNode }) {
  const { palette } = useApp();
  return (
    <View style={{ alignItems: 'center', gap: SPACE.sm, padding: SPACE.xl }}>
      <Icon name={icon} size={44} color={palette.muted} />
      <T variant="h2" style={{ textAlign: 'center' }}>{title}</T>
      <T variant="small" style={{ textAlign: 'center' }}>{text}</T>
      {action}
    </View>
  );
}

export function Loading() {
  const { palette } = useApp();
  return (
    <View style={{ padding: SPACE.xxl, alignItems: 'center' }}>
      <ActivityIndicator color={palette.primary} />
    </View>
  );
}

export function SectionTitle({ children, action }: { children: string; action?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: SPACE.sm }}>
      <T variant="h2">{children}</T>
      {action}
    </View>
  );
}

/** Aviso legal visible en pantallas con estimaciones o simulaciones. */
export function Disclaimer({ children }: { children: React.ReactNode }) {
  return <Banner icon="information-circle-outline">{children}</Banner>;
}
