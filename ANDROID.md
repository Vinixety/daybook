# The Daybook Android app

The Android app is the same Daybook, plus three **home-screen widgets**:

| Widget | What it shows | What a tap does |
|---|---|---|
| **Today** | Today's treat, today's goals, what's due (overdue, today, tomorrow) and, when the widget is tall enough, habits | Tap a circle to check it off. Tap the text to open that item. Tap the treat to plan the week. Tap **+** to add something |
| **Habits** | Each habit with today's status and streak | Tap to check in. For habits with an amount, like reading minutes, each tap adds one step |
| **Next test** | Days until the next test, its class and date, and more tests if there's room | Opens the test |

Touching and holding the app icon also gives shortcuts: **New item**, **Calendar** and **Start workout**.

The app loads the Daybook website inside it, so changes to the website reach the phone by themselves. A new APK is only needed when the widgets themselves change.

---

## 1. Tell Google about the Android app (parent, once, about 3 minutes)

Google doesn't let apps sign in from inside an app's web view, so the Android app signs in through the phone's own Google account system. Google needs a second, Android-type client in the **same** Cloud project to allow that.

1. Open <https://console.cloud.google.com/auth/clients?project=tensile-cable-517815-d8> (Google Auth Platform → **Clients**, in the Daybook project).
2. Click **Create client**.
3. Fill it in:
   - **Application type:** Android
   - **Name:** `Daybook Android`
   - **Package name:** `io.github.vinixety.daybook`
   - **SHA-1 certificate fingerprint:** `41:A0:99:93:0B:D2:92:FF:BC:8F:79:4E:20:41:A4:07:61:05:46:FB`
4. Click **Create**. There's nothing to copy afterwards. Leave the web client as it is, because the laptop and PC still use it.

It can take a few minutes before Google accepts sign-ins from the app.

## 2. Install the app on the Pixel

1. On the Pixel, open Chrome and go to <https://vinixety.github.io/daybook/download/Daybook.apk>. Or open Daybook in Chrome and tap **Settings → Get the Android app**.
2. If Chrome warns that the file might be harmful, tap **Download anyway**.
3. Open the downloaded file. Android asks to allow installs from Chrome: tap **Settings**, turn on **Allow from this source**, and go back.
4. Tap **Install**. Play Protect may warn that it doesn't recognise the app, because it isn't from the Play Store. Tap **More details → Install anyway**. If it offers to scan the app, that's fine too.
5. Open **Daybook**. Go to **Settings → Google account → Connect Google**, pick his account and allow access. His planner and gym log download from Drive.

If he installed the website version from Chrome before, open it once while online so its last changes reach Drive. After that he can remove it (touch and hold its icon → **Uninstall**). The website keeps working on the laptop and PC.

## 3. Add the widgets

1. Touch and hold an empty spot on the home screen and tap **Widgets**.
2. Scroll to **Daybook** and pick **Today** (a list: today's goals, what's due and habits), **Habits** (habit tiles) or **Next test**.
3. Drag it into place. To resize it, touch and hold the widget and drag the handles. The Today widget shows habits once it's tall enough.

Checks made on a widget are saved on the phone straight away, and sync to Drive a few seconds later when there's a connection. The widgets refresh every half hour, at midnight, and whenever something changes in the app.

---

## If something goes wrong

| What happens | What to do |
|---|---|
| "Google sign-in didn't finish" (app 1.0.0 said "error 8") | Google's sign-in screen closed without signing in. The app explains what each case means. Usually one of these: <br>• Google said **"Google hasn't verified this app"** and **Back to safety** was tapped. Tap **Continue** instead; it's your own app. <br>• Google said **"Access blocked"**: his Gmail isn't on the **Test users** list (see [SETUP.md](SETUP.md)). <br>• Google showed an error or closed straight away: step 1 hasn't been done, has a typo, or is too new. A new client can take from a few minutes to a few hours to start working. |
| "Google doesn't recognise the app yet" | Step 1 hasn't been done, or the package name or SHA-1 has a typo. Fix it, wait a few minutes and try again. |
| Google asks him to sign in again about once a week | See "Optional: stop the weekly sign-in" in [SETUP.md](SETUP.md). |
| A widget says "Open Daybook and sign in" | Open the app once and sign in. |
| A widget keeps switching between the list and the habit tiles (app 1.0.2 and earlier) | Install the latest app over the top. The widget then keeps its own layout. If it shows the tiles, it's the **Habits** widget. For the list, touch and hold it → **Remove**, then add the **Today** widget (step 3). |
| Widgets fall behind | Settings → Apps → Daybook → **App battery usage**, then allow background usage and choose **Unrestricted**. |
| Android refuses to install it because the developer isn't verified | Google is phasing in developer verification for apps installed outside the Play Store. If it reaches your country, the app's package name and signing key have to be registered with a (free) Android developer account first. |

## The signing key (keep it safe)

The APK is signed with a private key. It is **not** in this repository, because the repository is public. It was handed over as two files:

- `daybook-release.jks`, the key itself
- `keystore.properties`, its password

Keep both somewhere private, like a password manager or a private drive folder. They're needed to build an updated APK that installs over the old one. If they're ever lost: make a new key, uninstall the old app, install the new one, and put the new SHA-1 into the Android client from step 1. Nothing is lost, because his data is in Drive.

## Building it (developers)

The project is in `android/`, written in Kotlin. The widgets use Jetpack Glance.

You need JDK 17 or newer and the Android SDK with platform 36. Then:

```
cd android
# put daybook-release.jks and keystore.properties in this folder
./gradlew :app:testDebugUnitTest      # tests, including widget renders in app/build/widget-shots/
./gradlew :app:assembleRelease
cp app/build/outputs/apk/release/app-release.apk ../download/Daybook.apk
```

Raise `versionCode` in `android/app/build.gradle.kts` before each new release. Without `keystore.properties`, the release build is unsigned; `assembleDebug` always works.

| Path | Contents |
|---|---|
| `MainActivity.kt` | Hosts the website, and is the bridge for sign-in, file saving, the screen-awake setting and the theme |
| `data/` | The phone's copy of the planner. The merge rules match `js/store.js`, and a test checks that they do |
| `sync/` | Google sign-in, Drive sync and the background sync job |
| `widget/` | The three widgets and what their taps do |
| `js/native.js` (website) | The website's side of the bridge |
