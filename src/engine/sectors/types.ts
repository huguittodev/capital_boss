import type { MoneyDecimal, MoneyString } from '../money';
import type { BusinessEntity, TimestampMs } from '../types';

export interface SectorRawBaseline {
  readonly rawRevenue: InstanceType<typeof MoneyDecimal>;
  readonly rawExpense: InstanceType<typeof MoneyDecimal>;
}

export interface SectorEngineAdapter {
  readonly buildInitialEntityBase: (
    businessName: string,
    nowMs: TimestampMs,
  ) => { readonly cost: MoneyString; readonly base: Omit<BusinessEntity, 'id'> };
  readonly getUpgradeCost: (business: BusinessEntity) => MoneyString | null;
  readonly simulateNextUpgrade: (business: BusinessEntity) => BusinessEntity;
  readonly applyUpgrade: (business: BusinessEntity, upgradeCost: MoneyString) => BusinessEntity;
  readonly resolveRawBaseline: (
    business: BusinessEntity,
    atMs?: TimestampMs,
  ) => SectorRawBaseline;
}
