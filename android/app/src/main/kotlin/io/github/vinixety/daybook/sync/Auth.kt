package io.github.vinixety.daybook.sync

import android.accounts.Account
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.content.edit
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.auth.api.identity.ClearTokenRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.auth.api.identity.RevokeAccessRequest
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.Scope
import com.google.android.gms.tasks.Task
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/**
 * Google sign-in through Google Play services. The web page can't sign in inside an app
 * (Google blocks that), so the app gets the token and hands it to the page.
 * Uses the "Android" OAuth client registered for this app's package and signing key.
 */
object Auth {
    val SCOPES = listOf(
        "openid", "email", "profile",
        "https://www.googleapis.com/auth/drive.appdata",
        "https://www.googleapis.com/auth/calendar",
    )
    private const val PREFS = "auth"

    sealed interface Result {
        data class Token(val token: String, val granted: List<String>) : Result
        data class NeedsUser(val intent: PendingIntent) : Result
        /** [code] is what the web page shows help for; [detail] is the raw status, for troubleshooting. */
        data class Failed(val code: String, val detail: String) : Result
    }

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** The Google account he signed in with (known after the first sign-in). */
    fun email(ctx: Context): String? = prefs(ctx).getString("email", null)
    fun setEmail(ctx: Context, email: String?) = prefs(ctx).edit { if (email.isNullOrBlank()) remove("email") else putString("email", email) }

    /** Set once he has signed in; cleared when he disconnects. Background sync only runs while it's set. */
    fun signedIn(ctx: Context): Boolean = prefs(ctx).getBoolean("on", false)
    fun setSignedIn(ctx: Context, on: Boolean) = prefs(ctx).edit { putBoolean("on", on) }

    fun request(ctx: Context): AuthorizationRequest = AuthorizationRequest.builder()
        .setRequestedScopes(SCOPES.map { Scope(it) })
        .apply { email(ctx)?.let { setAccount(Account(it, "com.google")) } }
        .build()

    suspend fun authorize(ctx: Context, retries: Int = 1): Result = try {
        fromResult(Identity.getAuthorizationClient(ctx).authorize(request(ctx)).await())
    } catch (e: ApiException) {
        // Play services sometimes answers INTERNAL_ERROR once (often right after install); one quiet retry.
        if (e.statusCode == CommonStatusCodes.INTERNAL_ERROR && retries > 0) {
            delay(1500)
            authorize(ctx, retries - 1)
        } else Result.Failed(errorCode(e.statusCode), detail(e))
    } catch (e: Exception) {
        Result.Failed("error", e.message ?: e.javaClass.simpleName)
    }

    fun fromResult(r: AuthorizationResult): Result {
        val pi = r.pendingIntent
        if (r.hasResolution() && pi != null) return Result.NeedsUser(pi)
        val t = r.accessToken ?: return Result.Failed("no_token", "authorized without a token")
        return Result.Token(t, r.grantedScopes)
    }

    /**
     * What came back from Google's sign-in screen. No intent at all means the screen closed without an
     * answer: he backed out, tapped "Back to safety", Google showed "Access blocked", or Google gave up
     * because the Android client isn't set up. Play services would turn that into a meaningless
     * INTERNAL_ERROR (status 8), so it's answered here instead.
     */
    fun fromIntent(ctx: Context, resultCode: Int, data: Intent?): Result {
        if (data == null) return Result.Failed("closed", "result $resultCode, no data")
        return try {
            when (val r = fromResult(Identity.getAuthorizationClient(ctx).getAuthorizationResultFromIntent(data))) {
                is Result.NeedsUser -> Result.Failed("no_token", "asked again after the sign-in screen")
                else -> r
            }
        } catch (e: ApiException) {
            Result.Failed(errorCode(e.statusCode), "${detail(e)}, result $resultCode")
        }
    }

    fun errorCode(status: Int): String = when (status) {
        CommonStatusCodes.DEVELOPER_ERROR -> "developer_error" // 10: no Android client for this package + SHA-1
        CommonStatusCodes.NETWORK_ERROR -> "network" // 7
        CommonStatusCodes.CANCELED -> "closed" // 16: the screen was closed
        CommonStatusCodes.INTERNAL_ERROR -> "internal" // 8
        CommonStatusCodes.SIGN_IN_REQUIRED -> "sign_in_required" // 4: no usable Google account on the phone
        else -> "error_$status"
    }

    private fun detail(e: ApiException) = "status ${e.statusCode}" + (e.status.statusMessage?.takeIf { it.isNotBlank() }?.let { ": $it" } ?: "")

    /** A token without asking him anything, or null if Google needs him to tap through. */
    suspend fun silentToken(ctx: Context): String? = (authorize(ctx) as? Result.Token)?.token

    /** Forget a token Google rejected, so the next request gets a fresh one. */
    suspend fun clear(ctx: Context, token: String) {
        runCatching { Identity.getAuthorizationClient(ctx).clearToken(ClearTokenRequest.builder().setToken(token).build()).await() }
    }

    suspend fun signOut(ctx: Context, token: String?) {
        if (token != null) clear(ctx, token)
        val email = email(ctx)
        if (email != null) runCatching {
            Identity.getAuthorizationClient(ctx).revokeAccess(
                RevokeAccessRequest.builder().setAccount(Account(email, "com.google")).setScopes(SCOPES.map { Scope(it) }).build(),
            ).await()
        }
        setSignedIn(ctx, false)
        setEmail(ctx, null)
        SyncMeta.reset(ctx)
    }
}

suspend fun <T> Task<T>.await(): T = suspendCancellableCoroutine { c ->
    addOnSuccessListener { c.resume(it) }
    addOnFailureListener { c.resumeWith(kotlin.Result.failure(it)) }
    // A cancelled Play services task is reported as a failure, so a sign-in never ends silently.
    addOnCanceledListener { c.resumeWith(kotlin.Result.failure(IllegalStateException("Google cancelled the request"))) }
}
