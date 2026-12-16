# The web page talks to the app through WebMessageListener (no reflection), so nothing to keep there.
-dontwarn org.jetbrains.annotations.**

# Glance tells widgets apart by the class name of their GlanceAppWidget. R8 merged TodayWidget,
# HabitsWidget and TestWidget into one class (1.0.0–1.0.2), so one widget drew another's layout.
# Keeping them as separate, named classes stops that; build.gradle.kts checks it on every release.
-keep class * extends androidx.glance.appwidget.GlanceAppWidget
