# JODO Android test app

Open JODO, sign in as a verified resident or secretary, then enable gate alerts in Account. Accept the notification permission prompt. An arrival can then appear in the Android notification shade with **Approve entry** and **Deny entry**. The browser retains the signed-in session and handles both actions. Device volume, Do Not Disturb and notification settings control whether a sound or pop-up is allowed.

## Gate chime

The APK includes an original 1.16-second bell phrase. A browser that has verified JODO as a Trusted Web Activity can delegate arrivals to the APK's **Visitors at the gate** channel. The channel uses the bundled chime by default. Quiet updates have a separate silent channel. On Android 12 and later, notification decisions require unlocking when the device is locked.

The private demo requires Vercel Authentication. Android's link verifier needs unauthenticated HTTPS access to `/.well-known/assetlinks.json`, so the protected demo uses browser notifications. To use the same chime on that site:

1. Long-press the JODO app icon and choose **Gate chime**. You can also press Back from JODO to reach this screen. Tap **Preview chime**, then **Save gate chime**.
2. Android 10 and later save **JODO Gate.wav** in **Notifications/JODO**. On Android 6–9, choose the **Notifications** folder in the file picker.
3. Long-press a JODO browser notification, open its notification settings and select **JODO Gate** as the sound if the browser and device expose a sound picker. The choice affects that browser channel.

## Build

The launcher supports Android 6 and later. From the repository root on Windows, set `JAVA_HOME` to a JDK 17 or later and `ANDROID_HOME` to an Android SDK with Android 36 and Build Tools 36.0.0:

```powershell
powershell -ExecutionPolicy Bypass -File .\android\build.ps1
```

The Gradle wrapper verifies the pinned distribution checksum. The build uses Google's Android Browser Helper and AndroidX to launch the site, verify the browser's identity for notification delegation and request permission. The script signs and verifies `android/build/JODO.apk`. Preserve `android/build/jodo-test.keystore` locally to install updates over the existing sideloaded APK.

The repository's `public/.well-known/assetlinks.json` identifies the current test APK's signing certificate. For a verified resident deployment, use its origin in the Android manifest, app-side asset statement and launcher, and publish the matching release certificate on that origin. Test signing keys are for the private demo.

## Android check

On an isolated Android 12+ emulator or test device, run `android\gradlew.bat -p android connectedDebugAndroidTest`. The instrumentation check passes an actionable notification through the delegated service and checks the channel sound, unlock requirement, browser action intents and silent follow-up.
