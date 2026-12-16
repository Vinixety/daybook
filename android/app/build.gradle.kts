import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Release signing key lives outside the repository (see ANDROID.md).
val keyProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "io.github.vinixety.daybook"
    compileSdk = 36

    defaultConfig {
        applicationId = "io.github.vinixety.daybook"
        minSdk = 26
        targetSdk = 36
        versionCode = 4
        versionName = "1.0.3"
        buildConfigField("String", "WEB_URL", "\"https://vinixety.github.io/daybook/\"")
        buildConfigField("String", "WEB_ORIGIN", "\"https://vinixety.github.io\"")
    }

    signingConfigs {
        if (keyProps.getProperty("storeFile") != null) {
            create("release") {
                storeFile = rootProject.file(keyProps.getProperty("storeFile"))
                storePassword = keyProps.getProperty("storePassword")
                keyAlias = keyProps.getProperty("keyAlias")
                keyPassword = keyProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfigs.findByName("release")?.let { signingConfig = it }
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    testOptions {
        unitTests.isIncludeAndroidResources = true
        unitTests.all {
            // Robolectric downloads Android system jars at test time; use Google's Maven Central mirror.
            it.systemProperty("robolectric.dependency.repo.url", "https://maven-central.storage-download.googleapis.com/maven2")
            it.systemProperty("robolectric.dependency.repo.id", "google-maven-central")
        }
    }

    packaging {
        resources.excludes += setOf("META-INF/*.kotlin_module", "META-INF/AL2.0", "META-INF/LGPL2.1")
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.activity:activity-ktx:1.11.0")
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.work:work-runtime-ktx:2.10.5")
    implementation("androidx.glance:glance-appwidget:1.1.1")
    implementation("com.google.android.gms:play-services-auth:21.4.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
    testImplementation("org.robolectric:robolectric:4.16.1")
    testImplementation("androidx.test:core:1.7.0")
    testImplementation("androidx.glance:glance-appwidget-testing:1.1.1")
}

// Each widget must stay its own class after R8 (see proguard-rules.pro): fail the release build if not.
tasks.matching { it.name == "minifyReleaseWithR8" }.configureEach {
    doLast {
        val mapping = outputs.files.files.firstOrNull { it.name == "mapping.txt" && it.isFile }
            ?: throw GradleException("R8 wrote no mapping.txt, so the widget classes can't be checked.")
        val lines = mapping.readLines().toSet()
        for (w in listOf("TodayWidget", "HabitsWidget", "TestWidget")) {
            val cls = "io.github.vinixety.daybook.widget.$w"
            if ("$cls -> $cls:" !in lines) throw GradleException("R8 renamed or merged $cls; the widgets would mix up their layouts.")
        }
    }
}
