package io.github.vinixety.daybook.sync

import android.content.Context
import androidx.core.content.edit
import io.github.vinixety.daybook.data.Doc
import io.github.vinixety.daybook.data.Planner
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/** What this device last saw and sent, so unchanged files aren't downloaded or uploaded again. */
object SyncMeta {
    private fun p(ctx: Context) = ctx.getSharedPreferences("syncmeta", Context.MODE_PRIVATE)
    fun id(ctx: Context): String? = p(ctx).getString("id", null)
    fun ver(ctx: Context): String? = p(ctx).getString("ver", null)
    fun sent(ctx: Context): String? = p(ctx).getString("sent", null)
    fun lastOk(ctx: Context): Long = p(ctx).getLong("ok", 0)
    fun set(ctx: Context, id: String? = id(ctx), ver: String? = ver(ctx), sent: String? = sent(ctx)) = p(ctx).edit {
        putString("id", id); putString("ver", ver); putString("sent", sent)
    }
    fun ok(ctx: Context) = p(ctx).edit { putLong("ok", System.currentTimeMillis()) }
    fun reset(ctx: Context) = p(ctx).edit { clear() }
}

class HttpError(val code: Int, msg: String) : IOException("HTTP $code: $msg")

/**
 * planner.json in the Google Drive app folder: the same file the web app reads and writes.
 * Pull (download if it changed), merge with the phone's copy, push (upload if ours differs).
 */
object Drive {
    private const val API = "https://www.googleapis.com/drive/v3"
    private const val UP = "https://www.googleapis.com/upload/drive/v3"
    private const val NAME = "planner.json"

    /** Returns true if the phone's copy changed. Throws HttpError(401) when the token is bad. */
    fun sync(ctx: Context, token: String): Boolean {
        var changed = false
        // ---- pull ----
        val q = URLEncoder.encode("name='$NAME'", "UTF-8")
        val list = JSONObject(http("GET", "$API/files?spaces=appDataFolder&q=$q&fields=files(id,name,version)&pageSize=10", token))
        val files = list.optJSONArray("files")
        var best: JSONObject? = null
        if (files != null) for (i in 0 until files.length()) {
            val f = files.getJSONObject(i)
            if (best == null || f.optString("version").toLongOrNull() ?: 0 > best.optString("version").toLongOrNull() ?: 0) best = f
        }
        if (best == null) {
            SyncMeta.set(ctx, id = null, ver = null, sent = null)
        } else {
            val id = best.getString("id")
            val ver = best.optString("version")
            if (SyncMeta.ver(ctx) != ver || SyncMeta.id(ctx) != id) {
                val body = http("GET", "$API/files/$id?alt=media", token)
                val remote = Doc.parse(body)
                if (remote != null) changed = Planner.mergeIn(ctx, remote)
                // If our copy now matches Drive's, there's nothing to send back.
                val mine = Planner.json(ctx)
                val same = remote != null && mine == remote.toString()
                SyncMeta.set(ctx, id = id, ver = ver, sent = if (same && mine != null) hash(mine) else hash(body))
            }
        }
        // ---- push ----
        val mine = Planner.json(ctx) ?: return changed
        val doc = Doc.parse(mine) ?: return changed
        if (!Doc.hasContent(doc)) return changed // never overwrite Drive with an empty copy
        val h = hash(mine)
        val id = SyncMeta.id(ctx)
        if (h == SyncMeta.sent(ctx) && id != null) { SyncMeta.ok(ctx); return changed }
        val res = JSONObject(
            if (id != null) {
                try {
                    http("PATCH", "$UP/files/$id?uploadType=media&fields=id,version", token, mine, "application/json")
                } catch (e: HttpError) {
                    if (e.code != 404) throw e
                    create(token, mine)
                }
            } else create(token, mine),
        )
        SyncMeta.set(ctx, id = res.getString("id"), ver = res.optString("version"), sent = h)
        SyncMeta.ok(ctx)
        return changed
    }

    private fun create(token: String, body: String): String {
        val b = "daybook" + System.nanoTime()
        val meta = JSONObject().put("name", NAME).put("parents", org.json.JSONArray().put("appDataFolder")).put("mimeType", "application/json")
        val multipart = "--$b\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n$meta\r\n--$b\r\nContent-Type: application/json\r\n\r\n$body\r\n--$b--"
        return http("POST", "$UP/files?uploadType=multipart&fields=id,version", token, multipart, "multipart/related; boundary=$b")
    }

    /** The signed-in account's email address. */
    fun email(token: String): String? = runCatching {
        JSONObject(http("GET", "https://www.googleapis.com/oauth2/v3/userinfo", token)).optString("email").ifBlank { null }
    }.getOrNull()

    fun http(method: String, url: String, token: String, body: String? = null, type: String? = null): String {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            // HttpURLConnection has no PATCH; Google APIs accept the override header.
            if (method == "PATCH") {
                c.requestMethod = "POST"
                c.setRequestProperty("X-HTTP-Method-Override", "PATCH")
            } else c.requestMethod = method
            c.connectTimeout = 20_000
            c.readTimeout = 30_000
            c.setRequestProperty("Authorization", "Bearer $token")
            if (body != null) {
                c.doOutput = true
                c.setRequestProperty("Content-Type", type ?: "application/json")
                c.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }
            val code = c.responseCode
            if (code !in 200..299) {
                val err = runCatching { c.errorStream?.bufferedReader()?.readText() }.getOrNull() ?: ""
                throw HttpError(code, err.take(300))
            }
            return c.inputStream.bufferedReader(Charsets.UTF_8).readText()
        } finally {
            c.disconnect()
        }
    }

    /** FNV-1a fingerprint, to skip re-uploading an unchanged file. */
    fun hash(s: String): String {
        var h = 0x811c9dc5.toInt()
        for (ch in s) { h = h xor ch.code; h *= 0x01000193 }
        return Integer.toUnsignedString(h, 36) + ":" + s.length
    }
}
