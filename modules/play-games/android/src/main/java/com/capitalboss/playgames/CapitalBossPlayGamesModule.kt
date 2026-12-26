package com.capitalboss.playgames

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Phase 1.1 technical foundation for Google Play Games Services v2.
 * Exposes capability detection and guarded non-throwing async stubs for Phase 1.3/1.4
 * authentication and achievement synchronization.
 */
class CapitalBossPlayGamesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CapitalBossPlayGames")

    Function("isAvailable") {
      return@Function CapitalBossPlayGamesRuntime.manifestConfigured &&
        CapitalBossPlayGamesRuntime.sdkInitialized
    }

    Function("getCapabilitySnapshot") {
      return@Function mapOf(
        "platform" to "android",
        "nativeModuleAvailable" to true,
        "manifestConfigured" to CapitalBossPlayGamesRuntime.manifestConfigured,
        "sdkInitialized" to CapitalBossPlayGamesRuntime.sdkInitialized,
        "sdkVersion" to CapitalBossPlayGamesRuntime.SDK_VERSION,
      )
    }

    AsyncFunction("getSignInStatusAsync") {
      return@AsyncFunction buildGuardedUnavailableResult(
        notConfiguredMessage = "Google Play Games App ID is not configured in AndroidManifest.xml.",
        notImplementedMessage = "Google Play Games authentication is scheduled for Phase 1.3.",
      )
    }

    AsyncFunction("signInAsync") {
      return@AsyncFunction buildGuardedUnavailableResult(
        notConfiguredMessage = "Google Play Games App ID is not configured in AndroidManifest.xml.",
        notImplementedMessage = "Google Play Games authentication is scheduled for Phase 1.3.",
      )
    }

    AsyncFunction("unlockAchievementAsync") { _playGamesAchievementId: String ->
      return@AsyncFunction buildGuardedUnavailableResult(
        notConfiguredMessage = "Google Play Games App ID is not configured in AndroidManifest.xml.",
        notImplementedMessage = "Google Play Games achievement synchronization is scheduled for Phase 1.4.",
      )
    }

    AsyncFunction("setAchievementStepsAsync") { _playGamesAchievementId: String, _steps: Int ->
      return@AsyncFunction buildGuardedUnavailableResult(
        notConfiguredMessage = "Google Play Games App ID is not configured in AndroidManifest.xml.",
        notImplementedMessage = "Google Play Games incremental achievement sync is scheduled for Phase 1.4.",
      )
    }

    AsyncFunction("showAchievementsUIAsync") {
      return@AsyncFunction buildGuardedUnavailableResult(
        notConfiguredMessage = "Google Play Games App ID is not configured in AndroidManifest.xml.",
        notImplementedMessage = "Google Play Games native achievements UI is scheduled for Phase 1.4.",
      )
    }
  }

  private fun buildGuardedUnavailableResult(
    notConfiguredMessage: String,
    notImplementedMessage: String,
  ): Map<String, Any?> {
    if (!CapitalBossPlayGamesRuntime.manifestConfigured || !CapitalBossPlayGamesRuntime.sdkInitialized) {
      return mapOf(
        "ok" to false,
        "code" to "not_configured",
        "message" to notConfiguredMessage,
      )
    }
    return mapOf(
      "ok" to false,
      "code" to "not_implemented",
      "message" to notImplementedMessage,
    )
  }
}
