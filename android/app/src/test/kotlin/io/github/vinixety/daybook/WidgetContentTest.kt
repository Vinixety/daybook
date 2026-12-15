package io.github.vinixety.daybook

import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.glance.action.actionParametersOf
import androidx.glance.appwidget.testing.unit.hasRunCallbackClickAction
import androidx.glance.testing.unit.hasText
import androidx.glance.appwidget.testing.unit.runGlanceAppWidgetUnitTest
import androidx.test.core.app.ApplicationProvider
import io.github.vinixety.daybook.data.Doc
import io.github.vinixety.daybook.data.Model
import io.github.vinixety.daybook.widget.Keys
import io.github.vinixety.daybook.widget.TapHabitAction
import io.github.vinixety.daybook.widget.TodayContent
import io.github.vinixety.daybook.widget.ToggleDailyAction
import io.github.vinixety.daybook.widget.ToggleTaskAction
import org.json.JSONObject
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.time.LocalDate

/** The real (scrolling) Today widget: every row is there and wired to the right tap action. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
class WidgetContentTest {
    private val day = LocalDate.now()
    private val model = Model.today(Doc.empty().put("updated", 1).apply {
        getJSONArray("items").put(JSONObject("""{"id":"h1","title":"Worksheet 5.2","type":"homework","due":"${day.plusDays(1)}","u":1}"""))
        getJSONArray("dailies").put(JSONObject("""{"id":"g1","text":"Clean room","date":"$day","u":1}"""))
        getJSONArray("habits").put(JSONObject("""{"id":"read","name":"Read","kind":"amount","target":20,"unit":"min","step":5,"u":1}"""))
    }, day)

    @Test fun rowsAndActions() = runGlanceAppWidgetUnitTest {
        setContext(ApplicationProvider.getApplicationContext())
        setAppWidgetSize(DpSize(330.dp, 320.dp))
        provideComposable { TodayContent(model) }
        onNode(hasText("Worksheet 5.2")).assertExists()
        onNode(hasText("Clean room")).assertExists()
        onNode(hasText("0/20 min")).assertExists()
        onNode(hasRunCallbackClickAction<ToggleTaskAction>(actionParametersOf(Keys.id to "h1"))).assertExists()
        onNode(hasRunCallbackClickAction<ToggleDailyAction>(actionParametersOf(Keys.id to "g1"))).assertExists()
        onNode(hasRunCallbackClickAction<TapHabitAction>(actionParametersOf(Keys.id to "read"))).assertExists()
    }

    @Test fun smallWidgetHidesHabits() = runGlanceAppWidgetUnitTest {
        setContext(ApplicationProvider.getApplicationContext())
        setAppWidgetSize(DpSize(330.dp, 160.dp))
        provideComposable { TodayContent(model) }
        onNode(hasText("Worksheet 5.2")).assertExists()
        onNode(hasText("HABITS")).assertDoesNotExist()
    }
}
