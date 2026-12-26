package com.capitalboss.playgames

import android.app.Application
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import com.google.android.gms.games.PlayGamesSdk
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package

private const val PLAY_GAMES_APP_ID_META_DATA = "com.google.android.gms.games.APP_ID"
private val VALID_APP_ID_REGEX = Regex("^\\d{6,20}$")

/**
 * Process-local runtime status recorded safely during Application.onCreate().
 * Ensures PlayGamesSdk is initialized only when a valid numeric Play Console APP_ID
 * is declared in AndroidManifest.xml.
 */
object CapitalBossPlayGamesRuntime {
  @Volatile
  var manifestConfigured: Boolean = false
    internal set

  @Volatile
  var sdkInitialized: Boolean = false
    internal set

  internal const val SDK_VERSION: String = "22.1.0"
}

class CapitalBossPlayGamesAppLifecycleListener : ApplicationLifecycleListener {
  override fun onCreate(application: Application?) {
    super.onCreate(application)
    if (application == null) {
      return
    }

    val appId = readPlayGamesAppIdFromManifest(application)
    val isValid = appId != null && VALID_APP_ID_REGEX.matches(appId)
    CapitalBossPlayGamesRuntime.manifestConfigured = isValid
    if (!isValid) {
      CapitalBossPlayGamesRuntime.sdkInitialized = false
      return
    }

    try {
      PlayGamesSdk.initialize(application)
      CapitalBossPlayGamesRuntime.sdkInitialized = true
    } catch (_: Throwable) {
      CapitalBossPlayGamesRuntime.sdkInitialized = false
    }
  }

  private fun readPlayGamesAppIdFromManifest(application: Application): String? {
    return try {
      val pm = application.packageManager
      val appInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        pm.getApplicationInfo(
          application.packageName,
          PackageManager.ApplicationInfoFlags.of(PackageManager.GET_META_DATA.toLong()),
        )
      } else {
        @Suppress("DEPRECATION")
        pm.getApplicationInfo(application.packageName, PackageManager.GET_META_DATA)
      }
      val metaData = appInfo.metaData ?: return null
      val stringVal = metaData.getString(PLAY_GAMES_APP_ID_META_DATA)?.trim()
      val raw = if (!stringVal.isNullOrEmpty()) {
        stringVal
      } else {
        @Suppress("DEPRECATION")
        metaData.get(PLAY_GAMES_APP_ID_META_DATA)?.toString()?.trim()
      }
      if (raw.isNullOrEmpty()) null else raw
    } catch (_: Throwable) {
      null
    }
  }
}

class CapitalBossPlayGamesPackage : Package {
  override fun createApplicationLifecycleListeners(context: Context?): List<ApplicationLifecycleListener> {
    return listOf(CapitalBossPlayGamesAppLifecycleListener())
  }
}
