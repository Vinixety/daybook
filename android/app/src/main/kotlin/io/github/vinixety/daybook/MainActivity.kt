package io.github.vinixety.daybook

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.edit
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.lifecycleScope
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import io.github.vinixety.daybook.data.Planner
import io.github.vinixety.daybook.sync.Auth
import io.github.vinixety.daybook.sync.Drive
import io.github.vinixety.daybook.widget.Widgets
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import kotlin.math.max

/**
 * The Daybook screen: the web app (same as on his laptop) in a full-screen WebView, plus a small
 * message bridge so the page can sign in with Google through the phone, hand its data to the
 * widgets, save files and keep the screen on during workouts.
 */
class MainActivity : ComponentActivity() {
    private lateinit var root: FrameLayout
    private lateinit var web: WebView
    private var reply: JavaScriptReplyProxy? = null
    private var loaded = false

    private var authId: String? = null
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var saveJob: Triple<String, String, String>? = null // id, data, mime

    private val authLauncher = registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { res ->
        // If Android rebuilt this screen while Google's was open, the request id is gone: the answer
        // still goes to the page, as an event, instead of being dropped.
        val id = authId ?: ""
        authId = null
        when (val a = Auth.fromIntent(this, res.resultCode, res.data)) {
            is Auth.Result.Token -> deliverToken(id, a)
            is Auth.Result.Failed -> authFailed(id, a)
            is Auth.Result.NeedsUser -> authFailed(id, Auth.Result.Failed("no_token", "asked again"))
        }
    }

    private val openDoc = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        fileCallback?.onReceiveValue(uri?.let { arrayOf(it) })
        fileCallback = null
    }

    private val createDoc = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        val job = saveJob ?: return@registerForActivityResult
        saveJob = null
        val uri = res.data?.data
        if (uri == null) { send(msg("save", job.first).put("ok", false)); return@registerForActivityResult }
        lifecycleScope.launch {
            val ok = withContext(Dispatchers.IO) {
                runCatching { contentResolver.openOutputStream(uri, "wt")!!.use { it.write(job.second.toByteArray(Charsets.UTF_8)) } }.isSuccess
            }
            send(msg("save", job.first).put("ok", ok))
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        Planner.init(this)

        root = FrameLayout(this)
        web = WebView(this)
        root.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setContentView(root)
        applyTheme(savedDark(), savedBg())

        // Keep the page clear of the status bar, navigation bar and keyboard.
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, max(bars.bottom, ime.bottom))
            WindowInsetsCompat.CONSUMED
        }

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            setSupportMultipleWindows(false)
            userAgentString = "$userAgentString DaybookAndroid/${BuildConfig.VERSION_NAME}"
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "DaybookNative", setOf(BuildConfig.WEB_ORIGIN)) { _, message, origin, isMainFrame, proxy ->
                if (isMainFrame && origin.toString().trimEnd('/') == BuildConfig.WEB_ORIGIN) {
                    reply = proxy
                    flushOutbox()
                    onMessage(message)
                }
            }
        }

        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url.toString()
                if (url.startsWith(BuildConfig.WEB_URL) || url.startsWith("about:")) return false
                openExternal(request.url)
                return true
            }

            override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) { reply = null }

            override fun onPageFinished(view: WebView, url: String) { loaded = true }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) showOffline()
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                recreate()
                return true
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                return try { openDoc.launch(arrayOf("*/*")); true } catch (_: ActivityNotFoundException) { fileCallback = null; false }
            }
        }
        web.setDownloadListener { url, _, _, _, _ -> if (url.startsWith("http")) openExternal(Uri.parse(url)) }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else { isEnabled = false; onBackPressedDispatcher.onBackPressed(); isEnabled = true }
            }
        })

        AppState.pageListener = { send(JSONObject().put("t", "changed")) }

        if (savedInstanceState != null && web.restoreState(savedInstanceState) != null) loaded = true
        else web.loadUrl(BuildConfig.WEB_URL + routeOf(intent))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val route = routeOf(intent)
        if (route.isEmpty()) return
        if (loaded && reply != null) web.evaluateJavascript("location.hash=" + JSONObject.quote(route), null)
        else web.loadUrl(BuildConfig.WEB_URL + route)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onStart() { super.onStart(); AppState.pageVisible = true }
    override fun onStop() { AppState.pageVisible = false; super.onStop() }

    override fun onDestroy() {
        if (AppState.pageListener != null) AppState.pageListener = null
        reply = null
        root.removeView(web)
        web.destroy()
        super.onDestroy()
    }

    // ---------- messages from the page ----------

    private fun onMessage(m: WebMessageCompat) {
        val o = runCatching { JSONObject(m.data ?: return) }.getOrNull() ?: return
        val id = o.optString("id", "")
        when (o.optString("t")) {
            "hello" -> send(msg("hello", id).put("version", BuildConfig.VERSION_NAME).put("sha1", signingSha1()).put("signedIn", Auth.signedIn(this)).put("email", Auth.email(this) ?: ""))
            "auth" -> authorize(id, o.optBoolean("interactive", false))
            "clear" -> o.optString("token").takeIf { it.isNotEmpty() }?.let { t -> lifecycleScope.launch { Auth.clear(this@MainActivity, t); send(msg("clear", id)) } }
            "signout" -> lifecycleScope.launch {
                Auth.signOut(this@MainActivity, o.optString("token").ifEmpty { null })
                send(msg("signout", id))
            }
            "publish" -> {
                val doc = o.optString("doc")
                lifecycleScope.launch {
                    val changed = withContext(Dispatchers.Default) { Planner.mergeIn(this@MainActivity, doc) }
                    if (changed) Widgets.refresh(this@MainActivity)
                }
            }
            "pull" -> send(msg("pull", id).put("doc", Planner.json(this) ?: JSONObject.NULL))
            "save" -> save(id, o.optString("name", "daybook.json"), o.optString("mime", "application/json"), o.optString("data"))
            "awake" -> if (o.optBoolean("on")) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            "theme" -> {
                val dark = o.optBoolean("dark")
                val bg = o.optString("bg")
                getPreferences(MODE_PRIVATE).edit { putBoolean("dark", dark); putString("bg", bg) }
                applyTheme(dark, bg)
            }
            "open" -> runCatching { Uri.parse(o.optString("url")) }.getOrNull()?.let { openExternal(it) }
        }
    }

    private fun authorize(id: String, interactive: Boolean) {
        lifecycleScope.launch {
            try {
                when (val r = Auth.authorize(this@MainActivity)) {
                    is Auth.Result.Token -> deliverToken(id, r)
                    is Auth.Result.NeedsUser ->
                        if (interactive) {
                            authId = id
                            authLauncher.launch(IntentSenderRequest.Builder(r.intent.intentSender).build())
                        } else send(msg("auth", id).put("error", "consent_required"))
                    is Auth.Result.Failed -> authFailed(id, r)
                }
            } catch (e: Exception) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                authFailed(id, Auth.Result.Failed("error", e.message ?: e.javaClass.simpleName))
            }
        }
    }

    private fun deliverToken(id: String, r: Auth.Result.Token) {
        lifecycleScope.launch {
            if (Auth.email(this@MainActivity) == null) {
                withContext(Dispatchers.IO) { Drive.email(r.token) }?.let { Auth.setEmail(this@MainActivity, it) }
            }
            Auth.setSignedIn(this@MainActivity, true)
            send(
                msg("auth", id).put("token", r.token).put("granted", JSONArray(r.granted))
                    .put("email", Auth.email(this@MainActivity) ?: ""),
            )
        }
    }

    /** The page explains the error; the package name and SHA-1 are what Google Cloud's Android client needs. */
    private fun authFailed(id: String, f: Auth.Result.Failed) {
        Log.w("Daybook", "Google sign-in failed: ${f.code} (${f.detail})")
        send(msg("auth", id).put("error", f.code).put("detail", f.detail).put("pkg", packageName).put("sha1", signingSha1()))
    }

    private fun signingSha1(): String = runCatching {
        val sigs = if (Build.VERSION.SDK_INT >= 28) {
            packageManager.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo?.apkContentsSigners
        } else {
            @Suppress("DEPRECATION")
            packageManager.getPackageInfo(packageName, PackageManager.GET_SIGNATURES).signatures
        }
        MessageDigest.getInstance("SHA-1").digest(sigs!![0].toByteArray()).joinToString(":") { "%02X".format(it) }
    }.getOrDefault("")

    private fun save(id: String, name: String, mime: String, data: String) {
        saveJob = Triple(id, data, mime)
        val i = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, name)
        try { createDoc.launch(i) } catch (_: ActivityNotFoundException) { saveJob = null; send(msg("save", id).put("ok", false)) }
    }

    private fun msg(t: String, id: String) = JSONObject().put("t", t).apply { if (id.isNotEmpty()) put("id", id) }

    // Sign-in answers wait here while the page is (re)loading, so none is lost.
    private val outbox = ArrayDeque<JSONObject>()

    private fun send(o: JSONObject) {
        val r = reply
        if (r == null) {
            if (o.optString("t") == "auth") outbox.addLast(o)
            return
        }
        runCatching { r.postMessage(o.toString()) }
    }

    private fun flushOutbox() {
        while (outbox.isNotEmpty() && reply != null) send(outbox.removeFirst())
    }

    // ---------- helpers ----------

    private fun routeOf(i: Intent?): String {
        val d = i?.data ?: return ""
        if (d.scheme != "daybook") return ""
        val r = Uri.decode(d.path?.trimStart('/') ?: "")
        return if (r.startsWith("#")) r else ""
    }

    private fun openExternal(uri: Uri) {
        try { startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)) } catch (_: ActivityNotFoundException) { }
    }

    private fun savedDark(): Boolean = getPreferences(MODE_PRIVATE).let {
        if (it.contains("dark")) it.getBoolean("dark", false)
        else (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    }
    private fun savedBg(): String = getPreferences(MODE_PRIVATE).getString("bg", "") ?: ""

    private fun applyTheme(dark: Boolean, bg: String) {
        val color = runCatching { Color.parseColor(bg) }.getOrElse { if (dark) Color.parseColor("#191919") else Color.parseColor("#F7F7F5") }
        root.setBackgroundColor(color)
        web.setBackgroundColor(color)
        WindowCompat.getInsetsController(window, root).apply {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }
    }

    private fun showOffline() {
        loaded = false
        val html = """
            <!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
            <style>body{font-family:sans-serif;background:#f7f7f5;color:#37352f;display:flex;align-items:center;justify-content:center;height:90vh;margin:0;text-align:center;padding:24px}
            @media(prefers-color-scheme:dark){body{background:#191919;color:#e6e6e4}}a{display:inline-block;margin-top:16px;padding:10px 18px;border-radius:8px;background:#2383e2;color:#fff;text-decoration:none;font-weight:600}</style></head>
            <body><div><h2>You're offline</h2><p>Daybook needs the internet the first time it opens. After that it works offline.</p><a href="${BuildConfig.WEB_URL}">Try again</a></div></body></html>
        """.trimIndent()
        web.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
    }
}
