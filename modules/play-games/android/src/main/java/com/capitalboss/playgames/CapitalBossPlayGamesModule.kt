package com.capitalboss.playgames

import android.app.Activity
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.games.PlayGames
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Google Play Games Services v2 native module.
 * Phase 1.3 implements non-blocking authentication and current-player lookup.
 * Achievement synchronization and native achievements UI remain guarded stubs for Phase 1.4.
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

    AsyncFunction("getSignInStatusAsync") { promise: Promise ->
      val resolveOnce = createSingleResolver(promise)
      if (!CapitalBossPlayGamesRuntime.manifestConfigured || !CapitalBossPlayGamesRuntime.sdkInitialized) {
        resolveOnce(
          buildFailure(
            code = "not_configured",
            message = "Google Play Games App ID is not configured in AndroidManifest.xml.",
          ),
        )
        return@AsyncFunction
      }

      val activity = appContext.currentActivity
      if (activity == null || activity.isFinishing || activity.isDestroyed) {
        resolveOnce(
          buildFailure(
            code = "service_unavailable",
            message = "No active Android Activity available for Play Games authentication.",
          ),
        )
        return@AsyncFunction
      }

      try {
        PlayGames.getGamesSignInClient(activity).isAuthenticated().addOnCompleteListener { authTask ->
          if (!authTask.isSuccessful) {
            resolveOnce(mapExceptionToFailure(authTask.exception, isInteractiveSignIn = false))
            return@addOnCompleteListener
          }

          val isAuthenticated = authTask.result?.isAuthenticated() == true
          if (!isAuthenticated) {
            resolveOnce(
              mapOf(
                "ok" to true,
                "data" to mapOf(
                  "signedIn" to false,
                  "playerId" to null,
                  "displayName" to null,
                ),
              ),
            )
            return@addOnCompleteListener
          }

          fetchCurrentPlayer(activity, resolveOnce)
        }
      } catch (t: Throwable) {
        resolveOnce(
          buildFailure(
            code = "unknown_error",
            message = t.message ?: "Unexpected error checking Google Play Games auth status.",
          ),
        )
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("signInAsync") { promise: Promise ->
      val resolveOnce = createSingleResolver(promise)
      if (!CapitalBossPlayGamesRuntime.manifestConfigured || !CapitalBossPlayGamesRuntime.sdkInitialized) {
        resolveOnce(
          buildFailure(
            code = "not_configured",
            message = "Google Play Games App ID is not configured in AndroidManifest.xml.",
          ),
        )
        return@AsyncFunction
      }

      val activity = appContext.currentActivity
      if (activity == null || activity.isFinishing || activity.isDestroyed) {
        resolveOnce(
          buildFailure(
            code = "service_unavailable",
            message = "No active Android Activity available for Play Games authentication.",
          ),
        )
        return@AsyncFunction
      }

      try {
        PlayGames.getGamesSignInClient(activity).signIn().addOnCompleteListener { signInTask ->
          if (!signInTask.isSuccessful) {
            resolveOnce(mapExceptionToFailure(signInTask.exception, isInteractiveSignIn = true))
            return@addOnCompleteListener
          }

          val isAuthenticated = signInTask.result?.isAuthenticated() == true
          if (!isAuthenticated) {
            resolveOnce(
              buildFailure(
                code = "cancelled",
                message = "Google Play Games sign-in was cancelled or not completed.",
              ),
            )
            return@addOnCompleteListener
          }

          fetchCurrentPlayer(activity, resolveOnce)
        }
      } catch (t: Throwable) {
        resolveOnce(
          buildFailure(
            code = "unknown_error",
            message = t.message ?: "Unexpected error during Google Play Games sign-in.",
          ),
        )
      }
    }.runOnQueue(Queues.MAIN)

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

  private fun createSingleResolver(promise: Promise): (Map<String, Any?>) -> Unit {
    val resolved = AtomicBoolean(false)
    return { payload ->
      if (resolved.compareAndSet(false, true)) {
        promise.resolve(payload)
      }
    }
  }

  private fun fetchCurrentPlayer(
    activity: Activity,
    resolveOnce: (Map<String, Any?>) -> Unit,
  ) {
    try {
      PlayGames.getPlayersClient(activity).getCurrentPlayer().addOnCompleteListener { playerTask ->
        val player = if (playerTask.isSuccessful) playerTask.result else null
        if (player == null) {
          resolveOnce(mapExceptionToFailure(playerTask.exception, isInteractiveSignIn = false))
          return@addOnCompleteListener
        }

        val playerId = player.playerId?.trim()?.takeIf { it.isNotEmpty() }
        val displayName = player.displayName?.trim()?.takeIf { it.isNotEmpty() }
        resolveOnce(
          mapOf(
            "ok" to true,
            "data" to mapOf(
              "signedIn" to true,
              "playerId" to playerId,
              "displayName" to displayName,
            ),
          ),
        )
      }
    } catch (t: Throwable) {
      resolveOnce(
        buildFailure(
          code = "unknown_error",
          message = t.message ?: "Unexpected error retrieving Google Play Games player profile.",
        ),
      )
    }
  }

  @Suppress("DEPRECATION")
  private fun mapExceptionToFailure(
    exception: Exception?,
    isInteractiveSignIn: Boolean,
  ): Map<String, Any?> {
    if (exception is ApiException) {
      val code = when (exception.statusCode) {
        CommonStatusCodes.CANCELED -> "cancelled"
        CommonStatusCodes.NETWORK_ERROR,
        CommonStatusCodes.TIMEOUT,
        -> "network_error"
        CommonStatusCodes.SIGN_IN_REQUIRED -> if (isInteractiveSignIn) "cancelled" else "not_signed_in"
        CommonStatusCodes.DEVELOPER_ERROR -> "not_configured"
        CommonStatusCodes.SERVICE_VERSION_UPDATE_REQUIRED,
        CommonStatusCodes.SERVICE_DISABLED,
        CommonStatusCodes.ERROR,
        CommonStatusCodes.API_NOT_CONNECTED,
        -> "service_unavailable"
        else -> "unknown_error"
      }
      return buildFailure(
        code = code,
        message = exception.message ?: "Google Play Games API error (status ${exception.statusCode}).",
      )
    }

    return buildFailure(
      code = "unknown_error",
      message = exception?.message ?: "Unexpected Google Play Games authentication error.",
    )
  }

  private fun buildFailure(code: String, message: String): Map<String, Any?> {
    return mapOf(
      "ok" to false,
      "code" to code,
      "message" to message,
    )
  }

  private fun buildGuardedUnavailableResult(
    notConfiguredMessage: String,
    notImplementedMessage: String,
  ): Map<String, Any?> {
    if (!CapitalBossPlayGamesRuntime.manifestConfigured || !CapitalBossPlayGamesRuntime.sdkInitialized) {
      return buildFailure(
        code = "not_configured",
        message = notConfiguredMessage,
      )
    }
    return buildFailure(
      code = "not_implemented",
      message = notImplementedMessage,
    )
  }
}
