import { withSlideFromRight } from '@/components/SlideFromRightOverlay';
import { CoopCompanyDetailScreen } from '@/features/multiplayer/components/CoopCompanyDetailScreen';
import { useGameStore } from '@/stores/useGameStore';

function CoopCompanyDetailRoute() {
  const soloBalance = useGameStore((s) => s.gameState.profile.balance);
  const applySoloToCoopContribution = useGameStore((s) => s.applySoloToCoopContribution);

  return (
    <CoopCompanyDetailScreen
      soloBalance={soloBalance}
      onApplySoloContribution={(operationId, amount) => {
        const res = applySoloToCoopContribution(operationId, amount);
        return res.ok;
      }}
    />
  );
}

export default withSlideFromRight(CoopCompanyDetailRoute);
