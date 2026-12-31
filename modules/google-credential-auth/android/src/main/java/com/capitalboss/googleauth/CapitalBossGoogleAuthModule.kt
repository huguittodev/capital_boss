package com.capitalboss.googleauth

import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Native Android Credential Manager module for Google Sign-In WITH cryptographic OIDC nonce.
 *
 * Security invariants:
 *   - Sends ONLY the SHA-256 hashed nonce to Google via `GetSignInWithGoogleOption.Builder.setNonce`.
 *   - Returns ONLY the OIDC `idToken` (never logs tokens, emails, or account IDs).
 *   - Allows Supabase Auth to enforce `skip_nonce_check = false` end-to-end.
 */
class CapitalBossGoogleAuthModule : Module() {
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

  override fun definition() = ModuleDefinition {
    Name("CapitalBossGoogleAuth")

    Function("isAvailable") {
      true
    }

    AsyncFunction("signInAsync") { webClientId: String, hashedNonce: String, promise: Promise ->
      val trimmedClientId = webClientId.trim()
      val trimmedNonce = hashedNonce.trim()
      if (trimmedClientId.isEmpty()) {
        promise.resolve(mapOf("ok" to false, "code" to "provider_not_configured"))
        return@AsyncFunction
      }
      if (trimmedNonce.isEmpty()) {
        promise.resolve(mapOf("ok" to false, "code" to "invalid_nonce"))
        return@AsyncFunction
      }

      val activity = appContext.currentActivity
      if (activity == null) {
        promise.resolve(mapOf("ok" to false, "code" to "activity_unavailable"))
        return@AsyncFunction
      }

      val option = GetSignInWithGoogleOption.Builder(trimmedClientId)
        .setNonce(trimmedNonce)
        .build()
      val request = GetCredentialRequest.Builder()
        .addCredentialOption(option)
        .build()
      val credentialManager = CredentialManager.create(activity)

      scope.launch {
        try {
          val result = credentialManager.getCredential(
            context = activity,
            request = request,
          )
          val credential = result.credential
          if (credential is CustomCredential &&
            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
          ) {
            val googleCred = GoogleIdTokenCredential.createFrom(credential.data)
            val idToken = googleCred.idToken
            if (idToken.isBlank()) {
              promise.resolve(mapOf("ok" to false, "code" to "invalid_id_token"))
            } else {
              promise.resolve(mapOf("ok" to true, "idToken" to idToken))
            }
          } else {
            promise.resolve(mapOf("ok" to false, "code" to "invalid_id_token"))
          }
        } catch (_: GetCredentialCancellationException) {
          promise.resolve(mapOf("ok" to false, "code" to "user_cancelled"))
        } catch (_: NoCredentialException) {
          promise.resolve(mapOf("ok" to false, "code" to "no_google_account"))
        } catch (_: GoogleIdTokenParsingException) {
          promise.resolve(mapOf("ok" to false, "code" to "invalid_id_token"))
        } catch (e: GetCredentialException) {
          val msg = (e.message ?: "").lowercase()
          val mappedCode = when {
            msg.contains("cancel") -> "user_cancelled"
            msg.contains("network") || msg.contains("connect") -> "network_unavailable"
            msg.contains("timeout") -> "timeout"
            msg.contains("play services") || msg.contains("unavailable") -> "play_services_unavailable"
            msg.contains("developer") || msg.contains("10") -> "provider_not_configured"
            else -> "unexpected"
          }
          promise.resolve(mapOf("ok" to false, "code" to mappedCode))
        } catch (_: Exception) {
          promise.resolve(mapOf("ok" to false, "code" to "unexpected"))
        }
      }
    }

    AsyncFunction("signOutAsync") { promise: Promise ->
      val context = appContext.currentActivity ?: appContext.reactContext
      if (context == null) {
        promise.resolve(null)
        return@AsyncFunction
      }
      val credentialManager = CredentialManager.create(context)
      scope.launch {
        try {
          credentialManager.clearCredentialState(ClearCredentialStateRequest())
        } catch (_: Exception) {
          // Best-effort clear; Supabase signOut remains authoritative
        }
        promise.resolve(null)
      }
    }
  }
}
