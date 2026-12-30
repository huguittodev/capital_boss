import {
  createInitialSessionState,
  isResponseGenerationCurrent,
  reduceMultiplayerSession,
} from '@/services/multiplayer/auth/sessionLifecycle';
import { mapNativeGoogleSignInError } from '@/services/multiplayer/auth/googleAuthAdapter';

describe('Multiplayer session lifecycle & generation guards', () => {
  it('increments sessionGeneration across sign-out and account switching to reject stale responses', () => {
    let s = createInitialSessionState();
    s = reduceMultiplayerSession(s, { type: 'AUTHENTICATED', userId: 'user-a' });
    const genA = s.sessionGeneration;
    expect(isResponseGenerationCurrent(s, genA, 'user-a')).toBe(true);

    // Switch directly to user-b -> bumps generation!
    s = reduceMultiplayerSession(s, { type: 'AUTHENTICATED', userId: 'user-b' });
    expect(s.sessionGeneration).toBeGreaterThan(genA);
    expect(isResponseGenerationCurrent(s, genA, 'user-a')).toBe(false);
    expect(isResponseGenerationCurrent(s, s.sessionGeneration, 'user-b')).toBe(true);

    // Sign out bumps generation again and clears userId
    const genB = s.sessionGeneration;
    s = reduceMultiplayerSession(s, { type: 'SIGNED_OUT' });
    expect(s.userId).toBeNull();
    expect(s.sessionGeneration).toBeGreaterThan(genB);
    expect(isResponseGenerationCurrent(s, genB, 'user-b')).toBe(false);
  });

  it('transitions cleanly into restricted and configuration_unavailable states', () => {
    let s = reduceMultiplayerSession(createInitialSessionState(), { type: 'CONFIG_UNAVAILABLE' });
    expect(s.status).toBe('configuration_unavailable');

    s = reduceMultiplayerSession(s, { type: 'AUTHENTICATED', userId: 'u1' });
    const genBefore = s.sessionGeneration;
    s = reduceMultiplayerSession(s, { type: 'RESTRICTED', errorCode: 'account_restricted' });
    expect(s.status).toBe('restricted');
    expect(s.sessionGeneration).toBeGreaterThan(genBefore);
  });

  it('maps native Google Sign-In error codes into structured safe categories', () => {
    expect(mapNativeGoogleSignInError({ code: '12501' })).toBe('user_cancelled');
    expect(mapNativeGoogleSignInError({ code: 'PLAY_SERVICES_NOT_AVAILABLE' })).toBe('play_services_unavailable');
    expect(mapNativeGoogleSignInError({ code: 'DEVELOPER_ERROR' })).toBe('provider_not_configured');
    expect(mapNativeGoogleSignInError({ message: 'Network error' })).toBe('network_unavailable');
    expect(mapNativeGoogleSignInError({ message: 'Missing id token' })).toBe('invalid_id_token');
    expect(mapNativeGoogleSignInError('unknown')).toBe('unexpected');
  });
});
