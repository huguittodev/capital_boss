export const colors = {
  background: '#FFFFFF',
  surface: '#F3F6FA',
  surfaceElevated: '#EEF2F7',
  border: '#E2E8F0',
  borderAccent: '#CBD5E1',
  textPrimary: '#111827',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  textOnDark: '#F8FAFC',
  textOnDarkMuted: '#CBD5E1',

  primary: '#2563EB',
  primarySoft: '#EFF6FF',
  emerald: '#10B981',
  emeraldDark: '#059669',
  emeraldSoft: '#ECFDF5',
  tapGlow: 'rgba(16, 185, 129, 0.28)',
  gold: '#D97706',
  goldSoft: '#FEF3C7',
  danger: '#EF4444',
  dangerSoft: '#FEF2F2',
  info: '#0EA5E9',
  infoSoft: '#F0F9FF',

  heroGradient: ['#0D9488', '#155E75', '#1E293B'] as const,

  fortune: {
    balance: '#3B82F6',
    businesses: '#FB7185',
    stocks: '#FBBF24',
    realEstate: '#A855F7',
    transport: '#22C55E',
    collections: '#8B5CF6',
    crypto: '#14B8A6',
    residence: '#1E40AF',
  },
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  full: 9999,
} as const;

export const typography = {
  display: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700' as const,
  },
  h1: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700' as const,
  },
  h2: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700' as const,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400' as const,
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500' as const,
  },
} as const;
