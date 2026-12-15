package io.github.vinixety.daybook

import io.github.vinixety.daybook.data.Doc
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DocTest {
    private fun rec(id: String, u: Long, extra: String = "") = JSONObject("""{"id":"$id","u":$u$extra}""")
    private fun doc(vararg items: JSONObject, settingsU: Long = 0) = Doc.empty().apply {
        items.forEach { getJSONArray("items").put(it) }
        getJSONObject("settings").put("u", settingsU)
    }

    @Test fun newerRecordWins() {
        val now = System.currentTimeMillis()
        val a = doc(rec("x", now - 10, ""","title":"old""""))
        val b = doc(rec("x", now, ""","title":"new""""))
        assertEquals("new", Doc.find(Doc.merge(a, b), "items", "x")!!.getString("title"))
        assertEquals("new", Doc.find(Doc.merge(b, a), "items", "x")!!.getString("title"))
    }

    @Test fun recordsFromBothSidesAreKept() {
        val now = System.currentTimeMillis()
        val m = Doc.merge(doc(rec("a", now)), doc(rec("b", now)))
        assertEquals(2, m.getJSONArray("items").length())
    }

    @Test fun deletionsTravelAndOldTombstonesAreDropped() {
        val now = System.currentTimeMillis()
        val m = Doc.merge(doc(rec("x", now - 100)), doc(rec("x", now, ""","del":1""")))
        assertTrue(Doc.isDeleted(Doc.find(m, "items", "x")!!))
        assertTrue(Doc.live(m, "items").isEmpty())
        val old = Doc.merge(doc(rec("y", now - 121L * 86_400_000, ""","del":1""")), Doc.empty())
        assertEquals(null, Doc.find(old, "items", "y"))
    }

    @Test fun settingsWinAsAWhole() {
        val a = doc(settingsU = 5).apply { getJSONObject("settings").put("name", "A") }
        val b = doc(settingsU = 9).apply { getJSONObject("settings").put("name", "B") }
        assertEquals("B", Doc.merge(a, b).getJSONObject("settings").getString("name"))
        assertEquals("B", Doc.merge(b, a).getJSONObject("settings").getString("name"))
    }

    @Test fun emptyDocHasNoContent() {
        assertFalse(Doc.hasContent(Doc.empty()))
        assertTrue(Doc.hasContent(doc(rec("a", 1))))
    }

    /** Same answers as the web app's store.merge() (cases written by tools/merge-fixtures.mjs). */
    @Test fun matchesTheWebApp() {
        for (i in 0 until 25) {
            val text = javaClass.classLoader!!.getResource("merge/case$i.json").readText()
            val c = JSONObject(text)
            val m = Doc.merge(c.getJSONObject("a"), c.getJSONObject("b"), c.getLong("now"))
            val exp = c.getJSONObject("expected")
            assertEquals("case $i settings", exp.getLong("settings_u"), m.getJSONObject("settings").getLong("u"))
            assertEquals("case $i updated", exp.getLong("updated"), m.getLong("updated"))
            assertEquals("case $i extra", exp.opt("extra").takeIf { it != JSONObject.NULL }, m.opt("extra"))
            for (col in Doc.COLS) {
                val want = exp.getJSONObject(col)
                val got = m.getJSONArray(col)
                assertEquals("case $i $col count", want.length(), got.length())
                for (k in 0 until got.length()) {
                    val x = got.getJSONObject(k)
                    val w = want.getJSONArray(x.getString("id"))
                    assertEquals("case $i $col ${x.getString("id")} u", w.getLong(0), x.getLong("u"))
                    assertEquals("case $i $col ${x.getString("id")} title", w.getString(1), x.getString("title"))
                    assertEquals("case $i $col ${x.getString("id")} del", w.getInt(2) == 1, Doc.isDeleted(x))
                }
            }
        }
    }
}
