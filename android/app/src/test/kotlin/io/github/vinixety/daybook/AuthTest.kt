package io.github.vinixety.daybook

import android.app.Activity
import android.content.Context
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.ApiException
import io.github.vinixety.daybook.sync.Auth
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** What the app tells the page when Google's sign-in screen doesn't hand back a token. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
class AuthTest {
    private val ctx: Context = ApplicationProvider.getApplicationContext()

    @Test fun screenClosedWithoutAnswerIsClosedNotError8() {
        // Version 1.0.0 passed this straight to Play services, which turned it into status 8 (INTERNAL_ERROR).
        val r = Auth.fromIntent(ctx, Activity.RESULT_CANCELED, null)
        assertTrue(r is Auth.Result.Failed)
        assertEquals("closed", (r as Auth.Result.Failed).code)
        assertEquals("result 0, no data", r.detail)
    }

    @Test fun playServicesCallsAMissingAnswerError8() {
        // Why he saw "error 8": this is what 1.0.0 did with an empty answer from the sign-in screen.
        val e = runCatching { Identity.getAuthorizationClient(ctx).getAuthorizationResultFromIntent(null) }.exceptionOrNull()
        assertEquals(8, (e as ApiException).statusCode)
    }

    @Test fun anAnswerWithoutAStatusIsReadAsClosed() {
        val r = Auth.fromIntent(ctx, Activity.RESULT_CANCELED, Intent()) as Auth.Result.Failed
        assertEquals("closed", r.code)
        assertTrue(r.detail, r.detail.startsWith("status 16"))
    }

    @Test fun statusCodesGetNames() {
        assertEquals("developer_error", Auth.errorCode(10))
        assertEquals("network", Auth.errorCode(7))
        assertEquals("closed", Auth.errorCode(16))
        assertEquals("internal", Auth.errorCode(8))
        assertEquals("error_13", Auth.errorCode(13))
    }
}
