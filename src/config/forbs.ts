import type { MoneyString } from '@/engine/money';

export interface ForbsNpcSpec {
  readonly id: string;
  readonly name: string;
  readonly industryKey: string;
  readonly fortune: MoneyString;
}

export const FORBS_NPCS: readonly ForbsNpcSpec[] = [
  { id: 'npc_1', name: 'Henrik Lindholm', industryKey: 'forbs.industries.techAuto', fortune: '430000000000.00' },
  { id: 'npc_2', name: 'Damian Cross', industryKey: 'forbs.industries.ecommerce', fortune: '240000000000.00' },
  { id: 'npc_3', name: 'Julian Mercer', industryKey: 'forbs.industries.socialTech', fortune: '215000000000.00' },
  { id: 'npc_4', name: 'Laurent Delacroix', industryKey: 'forbs.industries.luxuryRetail', fortune: '180000000000.00' },
  { id: 'npc_5', name: 'Arthur Sterling', industryKey: 'forbs.industries.finance', fortune: '145000000000.00' },
  { id: 'npc_6', name: 'Viktor Solberg', industryKey: 'forbs.industries.tech', fortune: '95000000000.00' },
  { id: 'npc_7', name: 'Martin Keller', industryKey: 'forbs.industries.enterprise', fortune: '42000000000.00' },
  { id: 'npc_8', name: 'Rafael Mendoza', industryKey: 'forbs.industries.fashion', fortune: '12000000000.00' },
  { id: 'npc_9', name: 'Tariq Al-Mansoor', industryKey: 'forbs.industries.diversified', fortune: '2400000000.00' },
  { id: 'npc_10', name: 'Callum Vance', industryKey: 'forbs.industries.aviation', fortune: '350000000.00' },
  { id: 'npc_11', name: 'Clara Vance', industryKey: 'forbs.industries.realEstate', fortune: '25000000.00' },
  { id: 'npc_12', name: 'Mateo Rojas', industryKey: 'forbs.industries.logistics', fortune: '2500000.00' },
  { id: 'npc_13', name: 'Alex Mercer', industryKey: 'forbs.industries.retail', fortune: '250000.00' },
  { id: 'npc_14', name: 'Sofia Lin', industryKey: 'forbs.industries.mobility', fortune: '50000.00' },
  { id: 'npc_15', name: 'Daniel Cruz', industryKey: 'forbs.industries.startups', fortune: '10000.00' },
];
