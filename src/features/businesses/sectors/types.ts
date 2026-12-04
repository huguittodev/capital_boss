import type { BusinessEntity, MoneyString } from '@/engine';

export interface SectorDetailViewProps {
  readonly business: BusinessEntity;
  readonly balance: MoneyString;
  readonly activeTab: 'overview' | 'operations';
  readonly setActiveTab: (tab: 'overview' | 'operations') => void;
  readonly nowMs: number;
  readonly accentColor: string;
  readonly upgradeCost: MoneyString | null;
  readonly expectedGrowth: MoneyString | null;
  readonly canUpgrade: boolean;
  readonly showPositiveGrowth: boolean;
  readonly onUpgrade: () => void;
}
