export const fontFamilies = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const colors = {
  // Surfaces (Capital Boss — Obsidian Design System)
  backgroundDeep: '#030303',
  background: '#0A0A0C',
  surface: '#121216',
  surfaceElevated: '#1C1C21',
  surfaceInteractive: '#242429',
  border: '#29292E',
  borderSubtle: 'rgba(255, 255, 255, 0.06)',
  borderStrong: 'rgba(255, 255, 255, 0.12)',

  // Brand identity (Reserved electric purple)
  primary: '#7C3AED',
  primaryHover: '#9333EA',
  primaryPressed: '#6D28D9',
  primaryGlow: '#A855F7',
  primaryAccent: '#BF7AFB',
  primarySubtle: 'rgba(168, 85, 247, 0.10)',
  primaryBorder: 'rgba(168, 85, 247, 0.25)',

  // Financial & semantic tokens
  success: '#22C55E',
  successAccent: '#4ADE80',
  successSubtle: 'rgba(34, 197, 94, 0.10)',
  successBorder: 'rgba(34, 197, 94, 0.24)',
  danger: '#EF4444',
  dangerAccent: '#F87171',
  dangerSubtle: 'rgba(239, 68, 68, 0.10)',
  dangerBorder: 'rgba(239, 68, 68, 0.25)',
  warning: '#F59E0B',
  warningSubtle: 'rgba(245, 158, 11, 0.12)',
  warningBorder: 'rgba(245, 158, 11, 0.28)',
  information: '#38BDF8',
  infoSubtle: 'rgba(56, 189, 248, 0.10)',
  infoBorder: 'rgba(56, 189, 248, 0.24)',
  prestige: '#D4AF37',
  prestigeSubtle: 'rgba(212, 175, 55, 0.12)',
  prestigeBorder: 'rgba(212, 175, 55, 0.30)',

  // Typography
  textPrimary: '#FAFAFA',
  textSecondary: '#A1A1AA',
  textMuted: '#71717A',
  textDisabled: '#52525B',
  textOnPrimary: '#FAFAFA',

  // Selective glass & obsidian backdrops
  glassSurface: 'rgba(18, 18, 22, 0.90)',
  glassElevated: 'rgba(28, 28, 33, 0.94)',
  scrim: 'rgba(3, 3, 3, 0.78)',
  heroGradient: ['#161124', '#101016', '#0A0A0C'] as const,

  // Mapped dark aliases preserving existing semantic contracts
  borderAccent: 'rgba(255, 255, 255, 0.12)',
  textOnDark: '#FAFAFA',
  textOnDarkMuted: '#A1A1AA',
  primarySoft: 'rgba(168, 85, 247, 0.10)',
  emerald: '#22C55E',
  emeraldDark: '#4ADE80',
  emeraldSoft: 'rgba(34, 197, 94, 0.10)',
  tapGlow: 'rgba(168, 85, 247, 0.22)',
  gold: '#D4AF37',
  goldSoft: 'rgba(212, 175, 55, 0.12)',
  dangerSoft: 'rgba(239, 68, 68, 0.10)',
  info: '#38BDF8',
  infoSoft: 'rgba(56, 189, 248, 0.10)',

  fortune: {
    balance: '#38BDF8',
    businesses: '#A855F7',
    stocks: '#D4AF37',
    realEstate: '#BF7AFB',
    transport: '#22C55E',
    collections: '#F59E0B',
    crypto: '#4ADE80',
    residence: '#818CF8',
  },

  rarity: {
    common: {
      color: '#A1A1AA',
      bg: 'rgba(161, 161, 170, 0.12)',
      border: 'rgba(161, 161, 170, 0.28)',
    },
    uncommon: {
      color: '#22C55E',
      bg: 'rgba(34, 197, 94, 0.12)',
      border: 'rgba(34, 197, 94, 0.30)',
    },
    rare: {
      color: '#3B82F6',
      bg: 'rgba(59, 130, 246, 0.12)',
      border: 'rgba(59, 130, 246, 0.30)',
    },
    epic: {
      color: '#A855F7',
      bg: 'rgba(168, 85, 247, 0.12)',
      border: 'rgba(168, 85, 247, 0.32)',
    },
    legendary: {
      color: '#EAB308',
      bg: 'rgba(234, 179, 8, 0.14)',
      border: 'rgba(234, 179, 8, 0.35)',
    },
    mythic: {
      color: '#F43F5E',
      bg: 'rgba(244, 63, 94, 0.14)',
      border: 'rgba(244, 63, 94, 0.38)',
    },
  },
} as const;

export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

export const radii = {
  xs: 4,
  sm: 8,
  md: 10,
  lg: 12,
  xl: 14,
  xxl: 18,
  full: 9999,
} as const;

export const borderWidths = {
  hairline: 1,
  medium: 1.5,
  thick: 2,
} as const;

export const fontSizes = {
  display: 32,
  h1: 24,
  h2: 19,
  h3: 17,
  metric: 22,
  cardTitle: 16,
  body: 15,
  secondary: 13,
  caption: 12,
  micro: 11,
} as const;

export const typography = {
  display: {
    fontFamily: fontFamilies.bold,
    fontSize: fontSizes.display,
    lineHeight: 38,
    letterSpacing: -0.6,
  },
  h1: {
    fontFamily: fontFamilies.bold,
    fontSize: fontSizes.h1,
    lineHeight: 30,
    letterSpacing: -0.4,
  },
  h2: {
    fontFamily: fontFamilies.semibold,
    fontSize: fontSizes.h2,
    lineHeight: 25,
    letterSpacing: -0.2,
  },
  h3: {
    fontFamily: fontFamilies.semibold,
    fontSize: fontSizes.h3,
    lineHeight: 22,
  },
  metric: {
    fontFamily: fontFamilies.bold,
    fontSize: fontSizes.metric,
    lineHeight: 28,
    fontVariant: ['tabular-nums'] as ['tabular-nums'],
    letterSpacing: -0.3,
  },
  cardTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: fontSizes.cardTitle,
    lineHeight: 21,
  },
  body: {
    fontFamily: fontFamilies.regular,
    fontSize: fontSizes.body,
    lineHeight: 21,
  },
  bodyMedium: {
    fontFamily: fontFamilies.medium,
    fontSize: fontSizes.body,
    lineHeight: 21,
  },
  secondary: {
    fontFamily: fontFamilies.regular,
    fontSize: fontSizes.secondary,
    lineHeight: 18,
  },
  caption: {
    fontFamily: fontFamilies.medium,
    fontSize: fontSizes.caption,
    lineHeight: 16,
  },
  micro: {
    fontFamily: fontFamilies.semibold,
    fontSize: fontSizes.micro,
    lineHeight: 14,
    letterSpacing: 0.4,
  },
} as const;

export const shadows = {
  none: {
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  card: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 2,
  },
  elevated: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.38,
    shadowRadius: 12,
    elevation: 6,
  },
  glowPrimary: {
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 6,
  },
  modal: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.55,
    shadowRadius: 24,
    elevation: 16,
  },
} as const;

export const opacities = {
  pressed: 0.84,
  disabled: 0.46,
  subtle: 0.72,
  overlay: 0.78,
} as const;

export const durations = {
  immediate: 120,
  normal: 180,
  transition: 240,
  celebration: 420,
} as const;

export const iconSizes = {
  xs: 14,
  sm: 16,
  md: 18,
  lg: 22,
  xl: 26,
  hero: 48,
} as const;

export const chartTheme = {
  background: colors.surface,
  surface: colors.surfaceElevated,
  gridLine: 'rgba(255, 255, 255, 0.06)',
  axisLine: 'rgba(255, 255, 255, 0.12)',
  axisText: colors.textMuted,
  tooltipBg: colors.surfaceElevated,
  tooltipBorder: colors.borderStrong,
  positive: colors.success,
  negative: colors.danger,
  neutral: colors.primaryAccent,
  areaOpacityTop: 0.24,
  areaOpacityBottom: 0.01,
} as const;

export const navTheme = {
  background: colors.glassSurface,
  border: colors.borderSubtle,
  active: colors.primaryAccent,
  inactive: '#8E8E99',
  indicator: colors.primary,
  centerEmblemActive: colors.primary,
  centerEmblemInactive: colors.surfaceInteractive,
} as const;

export const financialStyles = {
  tabularValue: {
    fontVariant: ['tabular-nums'] as ['tabular-nums'],
  },
  positiveText: {
    color: colors.successAccent,
    fontVariant: ['tabular-nums'] as ['tabular-nums'],
  },
  negativeText: {
    color: colors.dangerAccent,
    fontVariant: ['tabular-nums'] as ['tabular-nums'],
  },
  prestigeText: {
    color: colors.prestige,
    fontVariant: ['tabular-nums'] as ['tabular-nums'],
  },
  mutedText: {
    color: colors.textSecondary,
  },
} as const;
