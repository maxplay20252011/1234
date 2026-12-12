export interface Palette {
  bg: string;
  card: string;
  text: string;
  muted: string;
  primary: string;
  onPrimary: string;
  accent: string;
  accentSoft: string;
  danger: string;
  dangerSoft: string;
  warn: string;
  warnSoft: string;
  border: string;
  chip: string;
}

export const LIGHT: Palette = {
  bg: '#FBF6EF',
  card: '#FFFFFF',
  text: '#2B2118',
  muted: '#7A6A5C',
  primary: '#D9622B',
  onPrimary: '#FFFFFF',
  accent: '#2F7D6B',
  accentSoft: '#E3F1EC',
  danger: '#C23B2E',
  dangerSoft: '#FBE6E3',
  warn: '#9A6B00',
  warnSoft: '#FFF1CC',
  border: '#EADFD2',
  chip: '#F3E8DA',
};

export const DARK: Palette = {
  bg: '#1B1612',
  card: '#26201A',
  text: '#F6EDE2',
  muted: '#B3A495',
  primary: '#F09A63',
  onPrimary: '#2B1608',
  accent: '#5CC2A8',
  accentSoft: '#1E3A33',
  danger: '#F07A70',
  dangerSoft: '#4A2420',
  warn: '#E8BC4A',
  warnSoft: '#43361A',
  border: '#3A3028',
  chip: '#33291F',
};

export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const RADIUS = { md: 14, lg: 20, pill: 999 } as const;
export const FONT = { hero: 56, title: 28, h2: 20, body: 17, small: 14 } as const;
