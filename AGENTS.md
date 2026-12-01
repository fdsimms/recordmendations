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
- Builds run locally (`npm run build:ios` is `eas build --local`), never on Expo's servers.
- `expo start --web` serves at the root and ignores `experiments.baseUrl`, so check
  /recordmendations/ paths with a production export (`npm run build:web`).
