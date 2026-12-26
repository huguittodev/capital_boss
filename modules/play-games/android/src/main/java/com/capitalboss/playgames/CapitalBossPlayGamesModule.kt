package com.capitalboss.playgames

import android.app.Activity
import android.content.Intent
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.games.GamesClientStatusCodes
import com.google.android.gms.games.PlayGames
import com.google.android.gms.games.achievement.Achievement
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

private const val RC_ACHIEVEMENTS_UI = 9003
private const val MAX_INCREMENTAL_STEPS = 10000

/**
 * Google Play Games Services v2 native module.
 * Implements authentication (Phase 1.3), standard & incremental achievement sync,
 * achievement state loading, and native achievements UI (Phase 1.4).
 */
class CapitalBossPlayGamesModule : Module() {
  private val pendingAchievementsUiResolver = AtomicReference<((Map<String, Any?>) -> Unit)?>(null)

  override fun definition() = ModuleDefinition {
    Name("CapitalBossPlayGames")

    OnActivityDestroys {
      val resolver = pendingAchievementsUiResolver.getAndSet(null)
      resolver?.invoke(
        buildFailure(
          code = "cancelled",
          message = "Activity destroyed before Google Play Games achievements UI completed.",
        ),
      )
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode == RC_ACHIEVEMENTS_UI) {
        val resolver = pendingAchievementsUiResolver.getAndSet(null)
        resolver?.invoke(
          mapOf(
            "ok" to true,
            "data" to mapOf(
              "shown" to true,
              "resultCode" to payload.resultCode,
            ),
          ),
        )
      }
    }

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

    AsyncFunction("unlockAchievementAsync") { playGamesAchievementId: String, expectedPlayerId: String?, promise: Promise ->
      val resolveOnce = createSingleResolver(promise)
      val trimmedId = playGamesAchievementId.trim()
      if (trimmedId.isEmpty()) {
        resolveOnce(
          buildFailure(
            code = "invalid_achievement_id",
            message = "Google Play Games achievement ID must be a non-empty string.",
          ),
        )
        return@AsyncFunction
      }

      val activity = requireReadyActivity(resolveOnce) ?: return@AsyncFunction
      ensureAuthenticated(activity, expectedPlayerId, resolveOnce) {
        try {
          PlayGames.getAchievementsClient(activity)
            .unlockImmediate(trimmedId)
            .addOnCompleteListener { task ->
              if (task.isSuccessful) {
                resolveOnce(
                  mapOf(
                    "ok" to true,
                    "data" to mapOf(
                      "unlocked" to true,
                      "deliveryState" to "sdk_accepted",
                    ),
                  ),
                )
                return@addOnCompleteListener
              }

              val ex = task.exception
              if (ex is ApiException && ex.statusCode == GamesClientStatusCodes.ACHIEVEMENT_UNLOCKED) {
                resolveOnce(
                  mapOf(
                    "ok" to true,
                    "data" to mapOf(
                      "unlocked" to true,
                      "deliveryState" to "remotely_confirmed",
                    ),
                  ),
                )
                return@addOnCompleteListener
              }

              resolveOnce(mapAchievementExceptionToFailure(ex))
            }
        } catch (t: Throwable) {
          resolveOnce(
            buildFailure(
              code = "unknown_error",
              message = t.message ?: "Unexpected error unlocking Google Play Games achievement.",
            ),
          )
        }
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setAchievementStepsAsync") { playGamesAchievementId: String, steps: Int, expectedPlayerId: String?, promise: Promise ->
      val resolveOnce = createSingleResolver(promise)
      val trimmedId = playGamesAchievementId.trim()
      if (trimmedId.isEmpty()) {
        resolveOnce(
          buildFailure(
            code = "invalid_achievement_id",
            message = "Google Play Games achievement ID must be a non-empty string.",
          ),
        )
        return@AsyncFunction
      }
      if (steps <= 0 || steps > MAX_INCREMENTAL_STEPS) {
        resolveOnce(
          buildFailure(
            code = "invalid_achievement_id",
            message = "Incremental achievement steps must be between 1 and $MAX_INCREMENTAL_STEPS.",
          ),
        )
        return@AsyncFunction
      }

      val activity = requireReadyActivity(resolveOnce) ?: return@AsyncFunction
      ensureAuthenticated(activity, expectedPlayerId, resolveOnce) {
        try {
          PlayGames.getAchievementsClient(activity)
            .setStepsImmediate(trimmedId, steps)
            .addOnCompleteListener { task ->
              if (task.isSuccessful) {
                resolveOnce(
                  mapOf(
                    "ok" to true,
                    "data" to mapOf(
                      "unlocked" to (task.result == true),
                      "steps" to steps,
                      "deliveryState" to "sdk_accepted",
                    ),
                  ),
                )
                return@addOnCompleteListener
              }

              val ex = task.exception
              if (ex is ApiException && ex.statusCode == GamesClientStatusCodes.ACHIEVEMENT_UNLOCKED) {
                resolveOnce(
                  mapOf(
                    "ok" to true,
                    "data" to mapOf(
                      "unlocked" to true,
                      "steps" to steps,
                      "deliveryState" to "remotely_confirmed",
                    ),
                  ),
                )
                return@addOnCompleteListener
              }

              resolveOnce(mapAchievementExceptionToFailure(ex))
            }
        } catch (t: Throwable) {
          resolveOnce(
            buildFailure(
              code = "unknown_error",
              message = t.message ?: "Unexpected error updating Google Play Games achievement steps.",
            ),
          )
        }
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("loadAchievementsAsync") { forceReload: Boolean, expectedPlayerId: String?, promise: Promise ->
      val resolveOnce = createSingleResolver(promise)
      val activity = requireReadyActivity(resolveOnce) ?: return@AsyncFunction
      ensureAuthenticated(activity, expectedPlayerId, resolveOnce) {
        try {
          PlayGames.getAchievementsClient(activity)
            .load(forceReload)
            .addOnCompleteListener { task ->
              if (!task.isSuccessful) {
                resolveOnce(mapAchievementExceptionToFailure(task.exception))
                return@addOnCompleteListener
              }

              val annotated = task.result
              val buffer = annotated?.get()
              val items = mutableListOf<Map<String, Any?>>()
              try {
                if (buffer != null) {
                  for (i in 0 until buffer.count) {
                    val ach = buffer.get(i)
                    val isIncremental = ach.getType() == Achievement.TYPE_INCREMENTAL
                    val isUnlocked = ach.getState() == Achievement.STATE_UNLOCKED
                    items.add(
                      mapOf(
                        "remoteId" to ach.getAchievementId(),
                        "unlocked" to isUnlocked,
                        "incremental" to isIncremental,
                        "currentSteps" to if (isIncremental) ach.getCurrentSteps() else null,
                        "totalSteps" to if (isIncremental) ach.getTotalSteps() else null,
                      ),
                    )
                  }
                }
              } finally {
                buffer?.release()
              }

              resolveOnce(
                mapOf(
                  "ok" to true,
                  "data" to mapOf(
                    "isStale" to (annotated?.isStale() == true),
                    "items" to items,
                  ),
                ),
              )
            }
        } catch (t: Throwable) {
          resolveOnce(
            buildFailure(
              code = "unknown_error",
              message = t.message ?: "Unexpected error loading Google Play Games achievements.",
            ),
          )
        }
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("showAchievementsUIAsync") { promise: Promise ->
      val resolveOnce = createSingleResolver(promise)
      val activity = requireReadyActivity(resolveOnce) ?: return@AsyncFunction
      ensureAuthenticated(activity, null, resolveOnce) {
        try {
          PlayGames.getAchievementsClient(activity)
            .getAchievementsIntent()
            .addOnCompleteListener { task ->
              if (!task.isSuccessful) {
                resolveOnce(mapAchievementExceptionToFailure(task.exception))
                return@addOnCompleteListener
              }

              val intent: Intent? = task.result
              if (intent == null) {
                resolveOnce(
                  buildFailure(
                    code = "service_unavailable",
                    message = "Google Play Games did not return an achievements UI intent.",
                  ),
                )
                return@addOnCompleteListener
              }

              val previous = pendingAchievementsUiResolver.getAndSet(resolveOnce)
              previous?.invoke(
                mapOf(
                  "ok" to false,
                  "code" to "cancelled",
                  "message" to "Achievements UI request superseded by a newer request.",
                ),
              )

              try {
                @Suppress("DEPRECATION")
                activity.startActivityForResult(intent, RC_ACHIEVEMENTS_UI)
              } catch (t: Throwable) {
                pendingAchievementsUiResolver.compareAndSet(resolveOnce, null)
                resolveOnce(
                  buildFailure(
                    code = "service_unavailable",
                    message = t.message ?: "Failed launching Google Play Games achievements UI.",
                  ),
                )
              }
            }
        } catch (t: Throwable) {
          resolveOnce(
            buildFailure(
              code = "unknown_error",
              message = t.message ?: "Unexpected error opening Google Play Games achievements UI.",
            ),
          )
        }
      }
    }.runOnQueue(Queues.MAIN)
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

  private fun requireReadyActivity(resolveOnce: (Map<String, Any?>) -> Unit): Activity? {
    if (!CapitalBossPlayGamesRuntime.manifestConfigured || !CapitalBossPlayGamesRuntime.sdkInitialized) {
      resolveOnce(
        buildFailure(
          code = "not_configured",
          message = "Google Play Games App ID is not configured in AndroidManifest.xml.",
        ),
      )
      return null
    }
    val activity = appContext.currentActivity
    if (activity == null || activity.isFinishing || activity.isDestroyed) {
      resolveOnce(
        buildFailure(
          code = "service_unavailable",
          message = "No active Android Activity available for Google Play Games.",
        ),
      )
      return null
    }
    return activity
  }

  private fun ensureAuthenticated(
    activity: Activity,
    expectedPlayerId: String?,
    resolveOnce: (Map<String, Any?>) -> Unit,
    onAuthenticated: () -> Unit,
  ) {
    try {
      PlayGames.getGamesSignInClient(activity).isAuthenticated().addOnCompleteListener { authTask ->
        if (!authTask.isSuccessful) {
          resolveOnce(mapExceptionToFailure(authTask.exception, isInteractiveSignIn = false))
          return@addOnCompleteListener
        }
        if (authTask.result?.isAuthenticated() != true) {
          resolveOnce(
            buildFailure(
              code = "not_signed_in",
              message = "Google Play Games player is not signed in.",
            ),
          )
          return@addOnCompleteListener
        }

        val expectedTrimmed = expectedPlayerId?.trim()?.takeIf { it.isNotEmpty() }
        if (expectedTrimmed == null) {
          onAuthenticated()
          return@addOnCompleteListener
        }

        PlayGames.getPlayersClient(activity).getCurrentPlayer().addOnCompleteListener { playerTask ->
          if (!playerTask.isSuccessful || playerTask.result == null) {
            resolveOnce(mapExceptionToFailure(playerTask.exception, isInteractiveSignIn = false))
            return@addOnCompleteListener
          }
          val activeId = playerTask.result?.playerId?.trim()?.takeIf { it.isNotEmpty() }
          if (activeId == null || activeId != expectedTrimmed) {
            resolveOnce(
              buildFailure(
                code = "account_mismatch",
                message = "Active Google Play Games player does not match save owner.",
              ),
            )
            return@addOnCompleteListener
          }
          onAuthenticated()
        }
      }
    } catch (t: Throwable) {
      resolveOnce(
        buildFailure(
          code = "unknown_error",
          message = t.message ?: "Unexpected error verifying Google Play Games authentication.",
        ),
      )
    }
  }

  @Suppress("DEPRECATION")
  private fun mapAchievementExceptionToFailure(exception: Exception?): Map<String, Any?> {
    if (exception is ApiException) {
      val code = when (exception.statusCode) {
        GamesClientStatusCodes.ACHIEVEMENT_UNKNOWN,
        GamesClientStatusCodes.ACHIEVEMENT_NOT_INCREMENTAL,
        GamesClientStatusCodes.ACHIEVEMENT_UNLOCK_FAILURE,
        -> "invalid_achievement_id"
        GamesClientStatusCodes.NETWORK_ERROR_NO_DATA,
        CommonStatusCodes.NETWORK_ERROR,
        CommonStatusCodes.TIMEOUT,
        -> "network_error"
        CommonStatusCodes.SIGN_IN_REQUIRED -> "not_signed_in"
        CommonStatusCodes.CANCELED -> "cancelled"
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
        message = exception.message ?: "Google Play Games achievement error (status ${exception.statusCode}).",
      )
    }
    return buildFailure(
      code = "unknown_error",
      message = exception?.message ?: "Unexpected Google Play Games achievement error.",
    )
  }

  private fun buildFailure(code: String, message: String): Map<String, Any?> {
    return mapOf(
      "ok" to false,
      "code" to code,
      "message" to message,
    )
  }
}
