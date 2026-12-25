# OmniLend Owner

Expo SDK 58 mobile portal for tenant owners. Dashboard, More and Profile are available. Management screens are placeholders.

## Local setup

Use Node 22.23.1 or a compatible newer Node 22 release. Run these commands in apps/owner_portal.

```sh
npm ci
cp -n .env.example .env
```

Set EXPO_PUBLIC_API_URL in .env to the full server base URL ending in /api. Expo embeds this public value in the app. Never include credentials or secrets. Use HTTPS for deployed environments and sensitive accounts.

## Physical Android device

1. Run the existing API on the development computer. Connect the computer and phone to the same trusted Wi-Fi network.
2. Find the computer's Wi-Fi address with `hostname -I` on Linux. Set `EXPO_PUBLIC_API_URL=http://<computer-LAN-address>:4270/api` using the actual address and API port. Use HTTP only for isolated development with test accounts. On a phone, localhost refers to the phone itself.
3. Confirm the API listens on the LAN and the network permits access to the API and Metro. Opening the base URL followed by /branch in the phone browser should return an authentication error. A timeout indicates a connectivity issue. If the device blocks HTTP, use an HTTPS endpoint.
4. Install the [SDK 58 Android version of Expo Go](https://expo.dev/go?sdkVersion=58&platform=android&device=true). Run `npm start -- --go --lan` and scan the terminal QR code in Expo Go. Restart with `npm start -- --go --lan --clear` after changing the URL.
5. Sign in with an authorized test owner. Verify mandatory password replacement if prompted, close and reopen the app, then use Profile → Sign out. Confirm Back cannot reopen protected screens.

## Android Studio emulator

Use `EXPO_PUBLIC_API_URL=http://10.0.2.2:4270/api` for a host-local development API. This is the [Android Emulator host alias](https://developer.android.com/studio/run/emulator-networking-address). Start the configured emulator and run `npm run android` with Android platform tools on PATH. Alternatively open the project from compatible Expo Go.

## Verification

```sh
npm run lint
npm test
npx expo install --check
npx expo-doctor
npx expo export --platform android
```

Tests simulate SecureStore and fetch. The Android export creates a JavaScript bundle and assets, not an installable APK. Set the intended API URL before exporting. Sessions expire locally or on an authenticated 401. A 403 preserves the session. The API provides no refresh or logout route. Server authorization remains authoritative.
