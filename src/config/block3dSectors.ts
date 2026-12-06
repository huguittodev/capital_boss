import type { MoneyString } from '@/engine/money';
import type {
  AiComputeModeId,
  AiModelTierId,
  FashionDropId,
  FashionPositioningId,
  PropertyBlueprintId,
} from '@/engine/types';

export interface PropertyBlueprintSpec {
  readonly id: PropertyBlueprintId;
  readonly nameKey: string;
  readonly minLevel: number;
  readonly buildCost: MoneyString;
  readonly durationSeconds: number;
  readonly instantSellPayout: MoneyString;
  readonly holdHourlyRent: MoneyString;
  readonly repGain: number;
}

export const PROPERTY_DEVELOPER_CONFIG = {
  OPENING_COST: '650000.00' as MoneyString,
  MAX_LEVEL: 10,
  UPGRADE_BASE_COST: '550000.00' as MoneyString,
  UPGRADE_COST_RATE: '1.85',
  MAX_HELD_DEVELOPMENTS: 12,
  BASE_HOURLY_REVENUE: '14500.00' as MoneyString,
  BASE_HOURLY_EXPENSE: '5000.00' as MoneyString,
  LEVEL_REVENUE_RATE: '1.42',
  LEVEL_EXPENSE_RATE: '1.30',
  BLUEPRINTS: [
    {
      id: 'townhouses',
      nameKey: 'businesses.detail.developerBlueprints.townhouses',
      minLevel: 1,
      buildCost: '450000.00',
      durationSeconds: 90,
      instantSellPayout: '760000.00',
      holdHourlyRent: '14000.00',
      repGain: 3,
    },
    {
      id: 'midrise_apartments',
      nameKey: 'businesses.detail.developerBlueprints.midrise_apartments',
      minLevel: 2,
      buildCost: '2200000.00',
      durationSeconds: 150,
      instantSellPayout: '3800000.00',
      holdHourlyRent: '68000.00',
      repGain: 5,
    },
    {
      id: 'commercial_plaza',
      nameKey: 'businesses.detail.developerBlueprints.commercial_plaza',
      minLevel: 4,
      buildCost: '11000000.00',
      durationSeconds: 240,
      instantSellPayout: '19500000.00',
      holdHourlyRent: '340000.00',
      repGain: 7,
    },
    {
      id: 'iconic_skyscraper',
      nameKey: 'businesses.detail.developerBlueprints.iconic_skyscraper',
      minLevel: 6,
      buildCost: '55000000.00',
      durationSeconds: 360,
      instantSellPayout: '98000000.00',
      holdHourlyRent: '1750000.00',
      repGain: 10,
    },
  ] as readonly PropertyBlueprintSpec[],
} as const;

export interface FashionPositioningSpec {
  readonly id: FashionPositioningId;
  readonly shortKey: string;
  readonly revMult: number;
  readonly expMult: number;
  readonly accentColor: string;
}

export interface FashionDropSpec {
  readonly id: FashionDropId;
  readonly nameKey: string;
  readonly minLevel: number;
  readonly launchCost: MoneyString;
  readonly instantPayout: MoneyString;
  readonly hypeBonusRatio: number;
  readonly durationSeconds: number;
  readonly prestigeGain: number;
}

export const FASHION_HOUSE_CONFIG = {
  OPENING_COST: '2200000.00' as MoneyString,
  MAX_LEVEL: 10,
  UPGRADE_BASE_COST: '1800000.00' as MoneyString,
  UPGRADE_COST_RATE: '1.88',
  BASE_HOURLY_REVENUE: '42000.00' as MoneyString,
  BASE_HOURLY_EXPENSE: '14000.00' as MoneyString,
  LEVEL_REVENUE_RATE: '1.46',
  LEVEL_EXPENSE_RATE: '1.32',
  POSITIONINGS: [
    {
      id: 'streetwear',
      shortKey: 'businesses.detail.fashionPositionings.streetwear',
      revMult: 1.0,
      expMult: 0.85,
      accentColor: '#DB2777',
    },
    {
      id: 'pret_a_porter',
      shortKey: 'businesses.detail.fashionPositionings.pret_a_porter',
      revMult: 1.25,
      expMult: 1.0,
      accentColor: '#9333EA',
    },
    {
      id: 'haute_couture',
      shortKey: 'businesses.detail.fashionPositionings.haute_couture',
      revMult: 1.55,
      expMult: 1.3,
      accentColor: '#B45309',
    },
  ] as readonly FashionPositioningSpec[],
  DROPS: [
    {
      id: 'capsule_drop',
      nameKey: 'businesses.detail.fashionDrops.capsule_drop',
      minLevel: 1,
      launchCost: '350000.00',
      instantPayout: '520000.00',
      hypeBonusRatio: 0.3,
      durationSeconds: 240,
      prestigeGain: 4,
    },
    {
      id: 'seasonal_runway',
      nameKey: 'businesses.detail.fashionDrops.seasonal_runway',
      minLevel: 3,
      launchCost: '2400000.00',
      instantPayout: '3600000.00',
      hypeBonusRatio: 0.55,
      durationSeconds: 360,
      prestigeGain: 7,
    },
    {
      id: 'met_gala_couture',
      nameKey: 'businesses.detail.fashionDrops.met_gala_couture',
      minLevel: 5,
      launchCost: '14000000.00',
      instantPayout: '21000000.00',
      hypeBonusRatio: 0.85,
      durationSeconds: 480,
      prestigeGain: 10,
    },
  ] as readonly FashionDropSpec[],
} as const;

export interface AiComputeModeSpec {
  readonly id: AiComputeModeId;
  readonly shortKey: string;
  readonly revMult: number;
  readonly trainTimeMult: number;
  readonly researchGainPct: number;
  readonly accentColor: string;
}

export interface AiModelSpec {
  readonly id: AiModelTierId;
  readonly nameKey: string;
  readonly minLevel: number;
  readonly trainCost: MoneyString;
  readonly trainSeconds: number;
  readonly apiMultiplier: number;
  readonly repGain: number;
}

export const AI_LAB_CONFIG = {
  OPENING_COST: '35000000.00' as MoneyString,
  MAX_LEVEL: 10,
  UPGRADE_BASE_COST: '28000000.00' as MoneyString,
  UPGRADE_COST_RATE: '1.92',
  BASE_HOURLY_REVENUE: '265000.00' as MoneyString,
  BASE_HOURLY_EXPENSE: '80000.00' as MoneyString,
  LEVEL_REVENUE_RATE: '1.52',
  LEVEL_EXPENSE_RATE: '1.35',
  COMPUTE_MODES: [
    {
      id: 'api_focus',
      shortKey: 'businesses.detail.aiModes.api_focus',
      revMult: 1.2,
      trainTimeMult: 1.0,
      researchGainPct: 0,
      accentColor: '#0284C7',
    },
    {
      id: 'balanced',
      shortKey: 'businesses.detail.aiModes.balanced',
      revMult: 1.05,
      trainTimeMult: 0.85,
      researchGainPct: 5,
      accentColor: '#4F46E5',
    },
    {
      id: 'research_focus',
      shortKey: 'businesses.detail.aiModes.research_focus',
      revMult: 0.9,
      trainTimeMult: 0.7,
      researchGainPct: 15,
      accentColor: '#7C3AED',
    },
  ] as readonly AiComputeModeSpec[],
  MODELS: [
    {
      id: 'v1_assistant',
      nameKey: 'businesses.detail.aiModels.v1_assistant',
      minLevel: 1,
      trainCost: '0.00',
      trainSeconds: 0,
      apiMultiplier: 1.0,
      repGain: 0,
    },
    {
      id: 'v2_multimodal',
      nameKey: 'businesses.detail.aiModels.v2_multimodal',
      minLevel: 2,
      trainCost: '18000000.00',
      trainSeconds: 180,
      apiMultiplier: 2.1,
      repGain: 6,
    },
    {
      id: 'v3_reasoning',
      nameKey: 'businesses.detail.aiModels.v3_reasoning',
      minLevel: 4,
      trainCost: '85000000.00',
      trainSeconds: 300,
      apiMultiplier: 4.2,
      repGain: 9,
    },
    {
      id: 'v4_frontier',
      nameKey: 'businesses.detail.aiModels.v4_frontier',
      minLevel: 6,
      trainCost: '380000000.00',
      trainSeconds: 420,
      apiMultiplier: 8.5,
      repGain: 12,
    },
  ] as readonly AiModelSpec[],
} as const;

export function findPropertyBlueprintSpec(id: PropertyBlueprintId): PropertyBlueprintSpec {
  return (
    PROPERTY_DEVELOPER_CONFIG.BLUEPRINTS.find((b) => b.id === id) ??
    PROPERTY_DEVELOPER_CONFIG.BLUEPRINTS[0]!
  );
}

export function findFashionPositioningSpec(id: FashionPositioningId): FashionPositioningSpec {
  return (
    FASHION_HOUSE_CONFIG.POSITIONINGS.find((p) => p.id === id) ??
    FASHION_HOUSE_CONFIG.POSITIONINGS[0]!
  );
}

export function findFashionDropSpec(id: FashionDropId): FashionDropSpec {
  return (
    FASHION_HOUSE_CONFIG.DROPS.find((d) => d.id === id) ??
    FASHION_HOUSE_CONFIG.DROPS[0]!
  );
}

export function findAiComputeModeSpec(id: AiComputeModeId): AiComputeModeSpec {
  return (
    AI_LAB_CONFIG.COMPUTE_MODES.find((m) => m.id === id) ??
    AI_LAB_CONFIG.COMPUTE_MODES[1]!
  );
}

export function findAiModelSpec(id: AiModelTierId): AiModelSpec {
  return AI_LAB_CONFIG.MODELS.find((m) => m.id === id) ?? AI_LAB_CONFIG.MODELS[0]!;
}
