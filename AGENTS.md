This is an Expo app (SDK 58, Expo Router) for iPhone and the web, plus a Node API in server/.

## Expo has changed: don't trust your training data

Before writing code that touches an Expo or React Native API, read the major version of `expo` in
package.json and check the versioned docs (https://docs.expo.dev/versions/v58.0.0/) or the package's
`.d.ts` in node_modules.

- `npx expo install <package>` to add an app dependency (it picks the SDK-compatible version).
- Navigation is Expo Router: `src/app/` holds routes only, each a thin wrapper around a screen in
  `src/screens/`. On iPhone the tab bar is the native one (`(tabs)/_layout.ios.tsx`); the web's is
  `(tabs)/_layout.tsx`.
- `ios/` and `android/` are generated (Continuous Native Generation): configure in app.json.
- The share extension is Swift in `targets/share/`, added to the Xcode project at prebuild by
  `plugins/withShareExtension.js`. It reads the session the app keeps in the App Group's Keychain
  group (`src/lib/storage.ts`, `targets/share/SharedSession.swift`): change one, change the other.
  Native changes need a new device build. `npx expo prebuild --platform ios --no-install` runs the
  plugins on any machine, a quick check that the target is still generated (delete `ios/` after).
- **Only `ios.yml`'s `build` compiles the Swift, it takes about 25 minutes, and it doesn't block a merge.** On a change
  to `modules/`, `targets/`, `plugins/` or `app.json`, leave auto-merge off until it passes. If it fails after the merge,
  open the fix straight away.
- Builds run locally (`npm run build:ios` is `eas build --local`), never on Expo's servers.
- `expo start --web` serves at the root and ignores `experiments.baseUrl`, so check
  /recordmendations/ paths with a production export (`npm run build:web`).
