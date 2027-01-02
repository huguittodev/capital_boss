import type { MultiplayerAuthErrorCode } from '../auth/googleAuthAdapter';

/** Canonical 2-decimal monetary string returned by server (`NUMERIC(24,2)` serialized as text). */
export type CanonicalMoneyString = string;

export interface CoopDividendBridgeReceipt {
  readonly entryId: number;
  readonly txId: string;
  readonly amount: CanonicalMoneyString;
  readonly category: 'auto_dividend_payout' | 'dividend_distribution' | 'coop_to_solo_withdrawal';
  readonly companyId: string | null;
  readonly createdAt: string;
}

export type PartnerSpecialty = 'navigator' | 'fleet_engineer' | 'trade_broker' | 'treasurer';
export type CompanyGovernanceMode = 'one_partner_one_vote' | 'ownership_weighted';

export interface MemberSpecialtyItem {
  readonly userId: string;
  readonly handle: string;
  readonly specialty: PartnerSpecialty;
}

export type MaritimeRegionId =
  | 'mediterranean'
  | 'north_atlantic'
  | 'panama_corridor'
  | 'indian_ocean'
  | 'east_asia'
  | 'arctic_express';

export type MaritimeShipClass =
  | 'feeder_freighter'
  | 'panamax_container'
  | 'vlcc_tanker'
  | 'megamax_carrier';

export interface MaritimeRegionCatalogItem {
  readonly id: MaritimeRegionId;
  readonly order: number;
  readonly minRegions: number;
  readonly unlocked: boolean;
  readonly baseCost: CanonicalMoneyString;
  readonly effectiveCost: CanonicalMoneyString;
}

export interface MaritimeShipCatalogItem {
  readonly id: MaritimeShipClass;
  readonly order: number;
  readonly minRegions: number;
  readonly unlocked: boolean;
  readonly owned: number;
  readonly idle: number;
  readonly baseCost: CanonicalMoneyString;
  readonly effectiveCost: CanonicalMoneyString;
  readonly hourlyRev: CanonicalMoneyString;
  readonly hourlyOpex: CanonicalMoneyString;
  readonly teu: number;
}

export interface MaritimeRouteItem {
  readonly id: string;
  readonly regionId: MaritimeRegionId;
  readonly order: number;
  readonly unlocked: boolean;
  readonly baseMult: string;
  readonly demandMult: string;
  readonly isHot: boolean;
  readonly assigned: Readonly<Record<string, number>>;
  readonly hourlyRev: CanonicalMoneyString;
}

export interface MaritimeConvoyItem {
  readonly id: string;
  readonly routeId: string;
  readonly status: 'sailing' | 'claimed';
  readonly launchedBy: string;
  readonly launchedByHandle: string;
  readonly joinedBy: string | null;
  readonly joinedByHandle: string | null;
  readonly dispatchCost: CanonicalMoneyString;
  readonly baseReward: CanonicalMoneyString;
  readonly synergyMult: string;
  readonly estimatedPayout: CanonicalMoneyString;
  readonly launchedAt: string;
  readonly completesAt: string;
  readonly isReady: boolean;
  readonly canJoin: boolean;
}

export interface MaritimeRecentConvoy {
  readonly id: string;
  readonly routeId: string;
  readonly launchedByHandle: string;
  readonly joinedByHandle: string | null;
  readonly synergyMult: string;
  readonly payout: CanonicalMoneyString;
}

export interface MaritimeOverview {
  readonly companyId: string;
  readonly serverNow: string;
  readonly governanceMode: CompanyGovernanceMode;
  readonly mySpecialty: PartnerSpecialty;
  readonly memberSpecialties: readonly MemberSpecialtyItem[];
  readonly operatingBalance: CanonicalMoneyString;
  readonly hourlyRevenue: CanonicalMoneyString;
  readonly hourlyOpex: CanonicalMoneyString;
  readonly hourlyNet: CanonicalMoneyString;
  readonly unlockedRegions: readonly MaritimeRegionId[];
  readonly fleetCounts: Readonly<Record<string, number>>;
  readonly idleCounts: Readonly<Record<string, number>>;
  readonly conditionBps: number;
  readonly maintenanceCost: CanonicalMoneyString;
  readonly nextSurgeInSec: number;
  readonly totalConvoysCompleted: number;
  readonly regions: readonly MaritimeRegionCatalogItem[];
  readonly ships: readonly MaritimeShipCatalogItem[];
  readonly routes: readonly MaritimeRouteItem[];
  readonly activeConvoy: MaritimeConvoyItem | null;
  readonly recentConvoys: readonly MaritimeRecentConvoy[];
}

export interface CompanyCapitalBridgeStatus {
  readonly companyId: string;
  readonly sectorId: CooperativeSectorId;
  readonly companyStatus: CompanyStatus;
  readonly governanceMode?: CompanyGovernanceMode;
  readonly mySpecialty?: PartnerSpecialty;
  readonly memberSpecialties?: readonly MemberSpecialtyItem[];
  readonly enabled: boolean;
  readonly scaleTier: number;
  readonly companyLevel: number;
  readonly expansionTier: number;
  readonly partnerLevel: number;
  readonly companyMult: string;
  readonly partnerMult: string;
  readonly baseDailyCap: CanonicalMoneyString;
  readonly hardDailyCap: CanonicalMoneyString;
  readonly dailyCap: CanonicalMoneyString;
  readonly usedToday: CanonicalMoneyString;
  readonly remainingToday: CanonicalMoneyString;
  readonly minContribution: CanonicalMoneyString;
  readonly minWithdrawal: CanonicalMoneyString;
  readonly walletBalance: CanonicalMoneyString;
  readonly utcDay: string;
  readonly resetsAt: string;
}

export interface ContributeSoloCapitalResult {
  readonly txId: string | null;
  readonly companyId: string;
  readonly amount: CanonicalMoneyString;
  readonly operatingBalance: CanonicalMoneyString;
  readonly scaleTier: number;
  readonly companyLevel: number;
  readonly expansionTier: number;
  readonly partnerLevel: number;
  readonly dailyCap: CanonicalMoneyString;
  readonly usedToday: CanonicalMoneyString;
  readonly remainingToday: CanonicalMoneyString;
  readonly utcDay: string;
}

export interface WithdrawCoopToSoloResult {
  readonly entryId: number;
  readonly txId: string;
  readonly amount: CanonicalMoneyString;
  readonly walletBalance: CanonicalMoneyString;
  readonly category: 'coop_to_solo_withdrawal';
  readonly createdAt: string;
}

export type MultiplayerLifecycleStatus =
  | 'active'
  | 'restricted'
  | 'deletion_requested'
  | 'disabled'
  | 'deleted';

export type MultiplayerModerationStatus = 'clear' | 'flagged' | 'restricted';

export type MultiplayerConnectionStatus = 'online' | 'offline' | 'backend_unavailable';

export type MultiplayerSyncStatus =
  | 'idle'
  | 'connecting'
  | 'live'
  | 'syncing'
  | 'reconnecting'
  | 'offline'
  | 'fallback';

export type CooperativeSectorId = 'tech_studio' | 'artisan_roastery' | 'clean_manufacturing' | 'maritime_fleet';
export type CooperativeDesk = 'ceo' | 'operations' | 'marketing' | 'finance';
export type PlayStyle = 'casual' | 'balanced' | 'active';
export type CompanyVisibility = 'private' | 'public';
export type CompanyStatus =
  | 'recruiting'
  | 'ready'
  | 'active'
  | 'expanding'
  | 'hibernating'
  | 'dissolving'
  | 'closed'
  | 'archived';

export type StructuredMessageCode =
  | 'ready_to_start'
  | 'lets_expand'
  | 'need_more_capital'
  | 'focus_production'
  | 'focus_sales'
  | 'review_finances'
  | 'good_work'
  | 'away_temporarily'
  | 'check_contract'
  | 'review_proposal'
  | 'reinvest_profits'
  | 'increase_capacity';

export type ActivityEventCode =
  | 'company_created'
  | 'member_joined'
  | 'member_left'
  | 'invitation_sent'
  | 'invitation_accepted'
  | 'invite_code_redeemed'
  | 'matchmaking_joined'
  | 'desks_updated'
  | 'recruiting_updated'
  | 'company_closed'
  | 'structured_message'
  | 'activation_consent'
  | 'company_activated'
  | 'executive_action'
  | 'budget_updated'
  | 'contract_accepted'
  | 'contract_completed'
  | 'contract_cancelled'
  | 'proposal_created'
  | 'proposal_voted'
  | 'proposal_executed'
  | 'dividend_paid'
  | 'distress_entered'
  | 'distress_recovered'
  | 'auto_dividend_paid'
  | 'payout_policy_updated'
  | 'solo_capital_contributed'
  | 'maritime_region_unlocked'
  | 'maritime_ship_bought'
  | 'maritime_route_assigned'
  | 'maritime_convoy_launched'
  | 'maritime_convoy_joined'
  | 'maritime_convoy_claimed'
  | 'maritime_fleet_maintained'
  | 'specialty_updated';

export type StrategicFocus = 'balanced' | 'growth' | 'efficiency' | 'quality';

export type ExecutiveActionCode =
  | 'ops_expand_capacity'
  | 'ops_boost_efficiency'
  | 'ops_improve_quality'
  | 'mkt_local_campaign'
  | 'mkt_brand_campaign'
  | 'mkt_reputation_pr'
  | 'fin_optimize_overhead'
  | 'fin_cost_restructure'
  | 'ceo_focus_growth'
  | 'ceo_focus_efficiency'
  | 'ceo_focus_quality'
  | 'ceo_company_expansion';

export type ContractArchetype = 'order_fulfillment' | 'capacity_milestone' | 'quality_standard';
export type ContractStatus = 'available' | 'accepted' | 'completed' | 'expired' | 'cancelled';

export type ProposalType =
  | 'dividend_distribution'
  | 'major_expansion'
  | 'reassign_desks'
  | 'company_closure'
  | 'set_payout_policy';
export type ProposalStatus = 'open' | 'approved' | 'rejected' | 'expired' | 'executed' | 'cancelled';

export type ReportReasonCode = 'offensive_name' | 'impersonation' | 'spam' | 'other';

export type MultiplayerAvatarId =
  | 'default_01'
  | 'founder_01'
  | 'founder_02'
  | 'strategist_01'
  | 'ops_01'
  | 'finance_01'
  | 'marketing_01'
  | 'builder_01';

export type MultiplayerErrorCode =
  | MultiplayerAuthErrorCode
  | 'invalid_handle'
  | 'reserved_handle'
  | 'handle_unavailable'
  | 'invalid_display_name'
  | 'invalid_avatar_id'
  | 'invalid_company_name'
  | 'reserved_company_name'
  | 'invalid_sector'
  | 'invalid_capacity'
  | 'invalid_desk'
  | 'invalid_target'
  | 'invalid_reason'
  | 'invalid_invite_code'
  | 'invite_code_inactive'
  | 'invite_code_expired'
  | 'invite_code_exhausted'
  | 'invitation_expired'
  | 'invitation_not_found'
  | 'invitation_already_pending'
  | 'company_not_found'
  | 'company_full'
  | 'company_private'
  | 'company_not_joinable'
  | 'company_limit_reached'
  | 'already_member'
  | 'blocked_user'
  | 'stale_offer'
  | 'forbidden'
  | 'rate_limit_exceeded'
  | 'match_expired'
  | 'match_not_available'
  | 'departure_requires_governance'
  | 'idempotency_payload_mismatch'
  | 'invalid_message_code'
  | 'company_not_ready'
  | 'company_not_active'
  | 'daily_contribution_cap_reached'
  | 'solo_bridge_disabled'
  | 'seed_wallet_ceiling_reached'
  | 'seed_daily_cap_reached'
  | 'seed_amount_exceeds_limit'
  | 'backup_gig_not_eligible'
  | 'backup_gig_daily_cap_reached'
  | 'backup_gig_not_ready'
  | 'starter_order_available'
  | 'region_already_unlocked'
  | 'region_locked'
  | 'ship_locked'
  | 'no_idle_ship'
  | 'no_assigned_ship'
  | 'convoy_already_active'
  | 'convoy_not_found'
  | 'convoy_cannot_self_join'
  | 'convoy_already_joined'
  | 'convoy_not_ready'
  | 'fleet_already_maintained'
  | 'specialty_on_cooldown'
  | 'route_has_no_ships'
  | 'invalid_operation_id'
  | 'ownership_invariant_violation'
  | 'activation_consent_incomplete'
  | 'unknown_action_code'
  | 'level_too_low'
  | 'max_level_reached'
  | 'campaign_already_active'
  | 'action_on_cooldown'
  | 'department_budget_exceeded'
  | 'insufficient_funds'
  | 'invalid_amount'
  | 'contract_cooldown_active'
  | 'contract_already_active'
  | 'contract_not_found'
  | 'contract_not_available'
  | 'contract_not_active'
  | 'contract_expired'
  | 'contract_daily_cap_reached'
  | 'contract_requirements_not_met'
  | 'invalid_proposal_type'
  | 'proposal_not_found'
  | 'proposal_not_open'
  | 'proposal_not_executable'
  | 'proposal_expired'
  | 'already_voted'
  | 'insufficient_distributable_earnings'
  | 'member_not_found'
  | 'already_processed'
  | 'staging_access_denied'
  | 'concurrent_conflict'
  | 'sector_not_available_for_new'
  | 'duplicate_sector_not_allowed'
  | 'partner_insufficient_funds'
  | 'starter_order_already_claimed'
  | 'starter_order_not_ready'
  | 'contract_requirements_impossible'
  | 'internal_error'
  | 'invalid_response'
  | 'timeout';

export interface MultiplayerProfile {
  readonly id: string;
  readonly handle: string;
  readonly displayName: string;
  readonly avatarId: string;
  readonly preferredLang: 'en' | 'es';
  readonly playStyle: PlayStyle;
  readonly preferredDesk: CooperativeDesk | 'any';
  readonly lifecycleStatus: MultiplayerLifecycleStatus;
  readonly moderationStatus: MultiplayerModerationStatus;
}

export interface PublicPlayerSummary {
  readonly id: string;
  readonly handle: string;
  readonly displayName: string;
  readonly avatarId: string;
  readonly preferredLang: 'en' | 'es';
  readonly playStyle: PlayStyle;
  readonly preferredDesk: CooperativeDesk | 'any';
}

export interface FriendEntry {
  readonly id: string;
  readonly handle: string;
  readonly displayName: string;
  readonly avatarId: string;
  readonly preferredLang: 'en' | 'es';
  readonly since: string;
}

export interface FriendRequestEntry {
  readonly requestId: string;
  readonly userId: string;
  readonly handle: string;
  readonly displayName: string;
  readonly avatarId: string;
  readonly createdAt: string;
}

export interface BlockedPlayerEntry {
  readonly id: string;
  readonly handle: string;
  readonly displayName: string;
  readonly blockedAt: string;
}

export interface SocialOverview {
  readonly friends: readonly FriendEntry[];
  readonly incomingRequests: readonly FriendRequestEntry[];
  readonly outgoingRequests: readonly FriendRequestEntry[];
  readonly blockedPlayers: readonly BlockedPlayerEntry[];
}

export interface CompanySummary {
  readonly id: string;
  readonly name: string;
  readonly sectorId: CooperativeSectorId;
  readonly visibility: CompanyVisibility;
  readonly status: CompanyStatus;
  readonly memberCount: number;
  readonly maxMembers: number;
  readonly ownershipFinalized: boolean;
  readonly preferredLang: 'en' | 'es';
  readonly playStyle: PlayStyle;
  readonly myOwnershipBps: number;
  readonly myDesks: readonly CooperativeDesk[];
  readonly isFounder: boolean;
}

export interface DiscoverableCompany {
  readonly id: string;
  readonly name: string;
  readonly sectorId: CooperativeSectorId;
  readonly status: CompanyStatus;
  readonly memberCount: number;
  readonly maxMembers: number;
  readonly preferredLang: 'en' | 'es';
  readonly playStyle: PlayStyle;
  readonly createdAt: string;
}

export interface CompanyMemberInfo {
  readonly userId: string;
  readonly handle: string;
  readonly displayName: string;
  readonly avatarId: string;
  readonly ownershipBps: number;
  readonly leadDesks: readonly CooperativeDesk[];
  readonly isFounder: boolean;
  readonly joinedAt: string;
}

export interface PendingCompanyInvitation {
  readonly id: string;
  readonly companyId: string;
  readonly companyName?: string;
  readonly sectorId?: CooperativeSectorId;
  readonly inviterHandle?: string;
  readonly inviteeId?: string;
  readonly inviteeHandle?: string;
  readonly memberCount?: number;
  readonly maxMembers?: number;
  readonly offeredOwnershipBps: number;
  readonly offeredDesks: readonly CooperativeDesk[];
  readonly expiresAt: string;
}

export interface InviteCodeSummary {
  readonly id: string;
  readonly codeHint: string;
  readonly maxUses: number;
  readonly usesCount: number;
  readonly status: 'active' | 'revoked' | 'exhausted' | 'expired';
  readonly expiresAt: string;
}

export interface CreatedInviteCode {
  readonly codeId: string;
  readonly inviteCode: string;
  readonly codeHint: string;
  readonly maxUses: number;
  readonly expiresAt: string;
}

export interface CompanyActivityItem {
  readonly id: string;
  readonly eventCode: ActivityEventCode;
  readonly actorHandle: string | null;
  readonly payload: Record<string, unknown>;
  readonly createdAt: string;
}

export interface CompanyStructuredMessageItem {
  readonly id: string;
  readonly senderId: string;
  readonly senderHandle: string;
  readonly messageCode: StructuredMessageCode;
  readonly createdAt: string;
}

export interface CompanyDashboard {
  readonly company: {
    readonly id: string;
    readonly name: string;
    readonly sectorId: CooperativeSectorId;
    readonly visibility: CompanyVisibility;
    readonly status: CompanyStatus;
    readonly memberCount: number;
    readonly maxMembers: number;
    readonly ownershipFinalized: boolean;
    readonly preferredLang: 'en' | 'es';
    readonly playStyle: PlayStyle;
    readonly createdBy: string;
    readonly operatingBalance: CanonicalMoneyString;
    readonly canManage: boolean;
  };
  readonly members: readonly CompanyMemberInfo[];
  readonly pendingInvitations: readonly PendingCompanyInvitation[];
  readonly activeInviteCodes: readonly InviteCodeSummary[];
  readonly activity: readonly CompanyActivityItem[];
  readonly messages: readonly CompanyStructuredMessageItem[];
}

export interface MyInvitationsOverview {
  readonly incoming: readonly PendingCompanyInvitation[];
  readonly outgoing: readonly PendingCompanyInvitation[];
}

export interface MatchmakingProposal {
  readonly companyId: string;
  readonly companyName: string;
  readonly sectorId: CooperativeSectorId;
  readonly memberCount: number;
  readonly maxMembers: number;
  readonly offeredOwnershipBps: number;
  readonly compatibilityScore: number;
}

export interface MatchmakingState {
  readonly active: boolean;
  readonly requestId?: string;
  readonly status?: 'searching' | 'proposal_available' | 'accepted' | 'cancelled' | 'expired';
  readonly expiresAt?: string;
  readonly proposal: MatchmakingProposal | null;
}

export interface CreateCompanyInput {
  readonly name: string;
  readonly sectorId: CooperativeSectorId;
  readonly visibility: CompanyVisibility;
  readonly maxMembers: 2 | 3 | 4;
  readonly preferredLang: 'en' | 'es';
  readonly playStyle: PlayStyle;
  readonly governanceMode?: CompanyGovernanceMode;
  readonly operationId: string;
}

export interface MatchmakingPreferences {
  readonly preferredSector: CooperativeSectorId | 'any';
  readonly preferredDesk: CooperativeDesk | 'any';
  readonly preferredSize: 2 | 3 | 4;
  readonly preferredLang: 'en' | 'es' | 'any';
  readonly playStyle: PlayStyle;
}

/** Explicitly marked snapshot — NEVER persisted into solo SQLite saves and NEVER authoritative client-side. */
export interface MultiplayerWalletSnapshot {
  readonly accountId: string;
  readonly balance: CanonicalMoneyString;
  readonly updatedAt: string;
  readonly syncedAtMs: number;
  readonly serverNow?: string;
  readonly lastReceiptAmount?: CanonicalMoneyString;
  readonly lastReceiptAt?: string | null;
}

export interface SyncMyCoopEarningsResult {
  readonly serverNow: string;
  readonly wallet: MultiplayerWalletSnapshot;
  readonly creditedThisSync: CanonicalMoneyString;
  readonly lastReceiptAmount: CanonicalMoneyString;
  readonly lastReceiptAt: string | null;
  readonly nextAutoPayoutAt: string | null;
}

export interface StarterWorkOrderState {
  readonly serverNow: string;
  readonly eligible: boolean;
  readonly alreadyClaimedLifetime: boolean;
  readonly rewardAmount: CanonicalMoneyString;
  readonly durationSeconds: number;
  readonly order: {
    readonly status: 'in_progress' | 'claimed';
    readonly rewardAmount: CanonicalMoneyString;
    readonly startedAt: string;
    readonly completesAt: string;
    readonly claimedAt: string | null;
    readonly isReady: boolean;
  } | null;
}

export type ActionBlockedReason =
  | 'max_level_reached'
  | 'level_too_low'
  | 'wrong_desk'
  | 'campaign_already_active'
  | 'action_on_cooldown'
  | 'already_active'
  | 'department_budget_exceeded'
  | 'insufficient_funds'
  | 'offline'
  | 'busy';

export interface ActionAvailabilityState {
  readonly code: ExecutiveActionCode;
  readonly desk: CooperativeDesk;
  readonly cost: CanonicalMoneyString;
  readonly enabled: boolean;
  readonly currentLevel: number;
  readonly maxLevel: number | null;
  readonly minCompanyLevel: number;
  readonly shortfall: CanonicalMoneyString;
  readonly budgetRemaining: CanonicalMoneyString | null;
  readonly activeUntil: string | null;
  readonly cooldownUntil: string | null;
  readonly responsibleHandles: readonly string[];
  readonly blockedReasons: readonly ActionBlockedReason[];
  readonly estimatedDeltaOrders: number;
  readonly estimatedDeltaHourlyNet: CanonicalMoneyString;
}

export interface DividendAllocationPreview {
  readonly userId: string;
  readonly handle: string;
  readonly displayName: string;
  readonly ownershipBps: number;
  readonly amount: CanonicalMoneyString;
}

export interface DividendPreviewItem {
  readonly pct: 25 | 50 | 100;
  readonly totalAmount: CanonicalMoneyString;
  readonly myAmount: CanonicalMoneyString;
  readonly remainingCash: CanonicalMoneyString;
  readonly allocations?: readonly DividendAllocationPreview[];
}

export interface MemberFundingReadiness {
  readonly userId: string;
  readonly ready: boolean;
}

export interface MultiplayerOperationResult {
  readonly found: boolean;
  readonly commandName?: string;
  readonly status?: 'completed' | 'rejected';
  readonly txId?: string | null;
  readonly cacheAvailable?: boolean;
  readonly responseJson?: Record<string, unknown> | null;
}

export interface CompanyProposalItem {
  readonly id: string;
  readonly proposalType: ProposalType;
  readonly payload: Record<string, unknown>;
  readonly status: ProposalStatus;
  readonly requiredBps: number;
  readonly requiredVoters: number;
  readonly expiresAt: string;
  readonly executedAt: string | null;
  readonly yesBps: number;
  readonly yesVoters: number;
  readonly myVote: boolean | null;
}

export interface CompanyBusinessOverview {
  readonly serverNow?: string;
  readonly stateVersion?: number;
  readonly lastSettledAt?: string;
  readonly nextRateChangeAt?: string | null;
  readonly capEndsAt?: string | null;
  readonly configVersion?: number;
  readonly simVersion: number;
  readonly companyLevel: number;
  readonly companyXp: number;
  readonly expansionTier: number;
  readonly staffCount?: number;
  readonly distressMode: boolean;
  readonly strategicFocus: StrategicFocus;
  readonly strategicFocusEndsAt: string | null;
  readonly activeCampaignCode: string | null;
  readonly marketingEndsAt: string | null;
  readonly campaignCooldownUntil: string | null;
  readonly baseCapacityUnits?: number;
  readonly permanentCapacityUnits?: number;
  readonly capacityUnits: number;
  readonly effectiveDemand: number;
  readonly fulfilledUnits: number;
  readonly utilizationBps: number;
  readonly qualityScore: number;
  readonly efficiencyScore: number;
  readonly reputationScore: number;
  readonly costOptBps: number;
  readonly hourlyRevenue: CanonicalMoneyString;
  readonly hourlyVarCost: CanonicalMoneyString;
  readonly hourlyFixedCost: CanonicalMoneyString;
  readonly hourlyNet: CanonicalMoneyString;
  readonly maintenanceRetainerHourly?: CanonicalMoneyString;
  readonly maintenanceRetainerCapHourly?: CanonicalMoneyString;
  readonly settledOperatingBalance?: CanonicalMoneyString;
  readonly pendingNetCredit?: CanonicalMoneyString;
  readonly operatingBalance: CanonicalMoneyString;
  readonly restrictedBalance: CanonicalMoneyString;
  readonly requiredReserve: CanonicalMoneyString;
  readonly distributableEarnings: CanonicalMoneyString;
  readonly cumulativeOperatingProfit: CanonicalMoneyString;
  readonly cumulativeDividendsPaid: CanonicalMoneyString;
  readonly contractsCompletedCount: number;
  readonly autoPayoutBps?: number;
  readonly autoPayoutIntervalMinutes?: number;
  readonly lastAutoPayoutAt?: string | null;
  readonly lastAutoPayoutAmount?: CanonicalMoneyString;
  readonly nextAutoPayoutAt?: string | null;
  readonly pendingAutoPayoutTotal?: CanonicalMoneyString;
  readonly myExpectedHourlyPayout?: CanonicalMoneyString;
  readonly levels: {
    readonly opsCap: number;
    readonly opsEff: number;
    readonly opsQual: number;
    readonly mktPr: number;
    readonly finOpt: number;
  };
  readonly budgets: {
    readonly ops: CanonicalMoneyString;
    readonly mkt: CanonicalMoneyString;
    readonly ceo: CanonicalMoneyString;
    readonly spentOps: CanonicalMoneyString;
    readonly spentMkt: CanonicalMoneyString;
    readonly spentCeo: CanonicalMoneyString;
  };
  readonly activation: {
    readonly fingerprint: string;
    readonly acceptedUserIds: readonly string[];
    readonly unanimousReady: boolean;
    readonly launchCostTotal?: CanonicalMoneyString;
    readonly myLaunchShare?: CanonicalMoneyString;
    readonly workingCapitalFunded?: CanonicalMoneyString;
    readonly restrictedReserveFunded?: CanonicalMoneyString;
    readonly defaultAutoPayoutBps?: number;
    readonly membersFundingReady?: readonly MemberFundingReadiness[];
  };
  readonly actionStates?: readonly ActionAvailabilityState[];
  readonly dividendPreviews?: readonly DividendPreviewItem[];
  readonly proposals: readonly CompanyProposalItem[];
}

export interface ContractRequirements {
  readonly requiredCapacity: number;
  readonly currentCapacity: number;
  readonly requiredStaff: number;
  readonly currentStaff: number;
  readonly requiredQuality: number;
  readonly currentQuality: number;
  readonly requiredEfficiency: number;
  readonly currentEfficiency: number;
  readonly minCompanyLevel: number;
  readonly currentCompanyLevel: number;
  readonly retainerHourly: CanonicalMoneyString;
}

export interface CompanyContractItem {
  readonly id: string;
  readonly templateCode: string;
  readonly archetype: ContractArchetype;
  readonly status: ContractStatus;
  readonly targetUnits: number;
  readonly targetRevenue: CanonicalMoneyString;
  readonly minQuality: number;
  readonly minCapacity: number;
  readonly minEfficiency: number;
  readonly progressUnits: number;
  readonly progressRevenue: CanonicalMoneyString;
  readonly rewardAmount: CanonicalMoneyString;
  readonly xpReward: number;
  readonly durationHours: number;
  readonly acceptedAt: string | null;
  readonly expiresAt: string | null;
  readonly completedAt: string | null;
  readonly meta?: Record<string, unknown>;
  readonly isClaimable?: boolean;
  readonly completedBeforeExpiry?: boolean;
  readonly canAccept?: boolean;
  readonly blockedReasons?: readonly string[];
  readonly requirements?: ContractRequirements;
}

export interface CompanyContractsOverview {
  readonly serverNow?: string;
  readonly dailyCompletedCount?: number;
  readonly dailyCap?: number;
  readonly contractCooldownUntil?: string | null;
  readonly available: readonly CompanyContractItem[];
  readonly active: CompanyContractItem | null;
  readonly completed: readonly CompanyContractItem[];
}

export interface ActivationConsentResult {
  readonly fingerprint: string;
  readonly acceptedCount: number;
  readonly requiredCount: number;
  readonly unanimousReady: boolean;
}

export interface ActivateCompanyResult {
  readonly companyId: string;
  readonly status: CompanyStatus;
  readonly ownershipFinalized: boolean;
  readonly operatingFunded: CanonicalMoneyString;
  readonly restrictedFunded: CanonicalMoneyString;
  readonly txId: string | null;
}

export interface ExecutiveActionResult {
  readonly txId: string | null;
  readonly actionCode: ExecutiveActionCode;
  readonly costCharged: CanonicalMoneyString;
  readonly settledBeforeAction: CanonicalMoneyString;
  readonly operatingBalance: CanonicalMoneyString;
  readonly companyXp: number;
  readonly companyLevel: number;
  readonly beforeOrders?: number;
  readonly afterOrders?: number;
  readonly beforeHourlyNet?: CanonicalMoneyString;
  readonly afterHourlyNet?: CanonicalMoneyString;
}

export interface BackupGigItem {
  readonly id: string;
  readonly status: 'in_progress' | 'claimed' | 'cancelled';
  readonly rewardAmount: CanonicalMoneyString;
  readonly startedAt: string;
  readonly completesAt: string;
  readonly claimedAt: string | null;
  readonly isReady: boolean;
}

export interface CoopSeedFundingStatus {
  readonly enabled: boolean;
  readonly serverNow: string;
  readonly utcDay: string;
  readonly walletBalance: CanonicalMoneyString;
  readonly walletCeiling: CanonicalMoneyString;
  readonly dailyCap: CanonicalMoneyString;
  readonly minAmount: CanonicalMoneyString;
  readonly usedToday: CanonicalMoneyString;
  readonly dailyRemaining: CanonicalMoneyString;
  readonly maxFundable: CanonicalMoneyString;
  readonly starterClaimed: boolean;
  readonly hasOperationalCompany: boolean;
  readonly backupGig: {
    readonly enabled: boolean;
    readonly eligible: boolean;
    readonly rewardAmount: CanonicalMoneyString;
    readonly durationSeconds: number;
    readonly claimedToday: number;
    readonly dailyCapCount: number;
    readonly activeGig: BackupGigItem | null;
  };
}

export interface FundCoopWalletFromSoloResult {
  readonly txId: string | null;
  readonly amount: CanonicalMoneyString;
  readonly walletBalance: CanonicalMoneyString;
  readonly walletCeiling: CanonicalMoneyString;
  readonly dailyCap: CanonicalMoneyString;
  readonly usedToday: CanonicalMoneyString;
  readonly dailyRemaining: CanonicalMoneyString;
  readonly maxFundable: CanonicalMoneyString;
  readonly utcDay: string;
}

export interface StartBackupGigResult {
  readonly id: string;
  readonly status: string;
  readonly rewardAmount: CanonicalMoneyString;
  readonly startedAt: string;
  readonly completesAt: string;
  readonly isReady: boolean;
}

export interface ClaimBackupGigResult {
  readonly gigId: string;
  readonly txId: string | null;
  readonly rewardAmount: CanonicalMoneyString;
  readonly walletBalance: CanonicalMoneyString;
  readonly claimedToday: number;
}

export interface MultiplayerError {
  readonly code: MultiplayerErrorCode;
  readonly retryable: boolean;
  readonly httpStatus?: number;
  readonly operation?: string;
  readonly sqlState?: string;
  readonly durationMs?: number;
  readonly correlationId?: string;
}

export type MultiplayerResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: MultiplayerError };
