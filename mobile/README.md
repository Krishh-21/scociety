# JODO for Android

This client uses Expo SDK 57 and React Native 0.86.3, matching Colfy and Rimvly. Screens render with React Native. The client keeps its session in Expo SecureStore and uses `/api/mobile` on the same Next.js backend as the web app.

## Preview on an Android emulator

From the repository root, build the server and start it with a disposable database:

```powershell
npm run build
$env:JODO_AUTH_MODE = 'demo'
$env:JODO_NATIVE_DEMO = '1'
$env:JODO_DB = Join-Path $env:TEMP ('jodo-native-demo-' + [guid]::NewGuid() + '.db')
npx next start -H 127.0.0.1 -p 3196
```

In a second terminal, set up the Android SDK and run:

```powershell
cd mobile
npm ci
$env:EXPO_PUBLIC_JODO_API_ORIGIN = 'http://10.0.2.2:3196'
$env:EXPO_PUBLIC_JODO_LOCAL_PREVIEW = '1'
npx expo prebuild --platform android --no-install
.\android\gradlew.bat -p android assembleRelease --console plain
```

Install `android/app/build/outputs/apk/release/app-release.apk` on the emulator. The preview uses a separate package ID from the earlier JODO launcher and is signed with a development key. In the web demo, choose the same flat or guard role to see the shared records.

## Production coverage

Use the resident HTTPS host as `EXPO_PUBLIC_JODO_API_ORIGIN`. The native demo switch is limited to explicitly enabled local SQLite servers. This first native release includes sign-in and flat requests, resident and guard gate flows, guest passes, notice and amenity lists, dues, helpdesk and the inbox. Native Google sign-in, the SMS security challenge, background push and the remaining web-only workflows need their own implementations before a production release.
