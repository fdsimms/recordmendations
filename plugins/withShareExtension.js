const path = require('path');
const { withXcodeProject } = require('@expo/config-plugins');
const { APP_GROUP_ID } = require('./withAppGroup');
const { addAppExtensionTarget } = require('./lib/nativeTarget');

// Adds "Recordmendations" to other apps' share sheets, into the generated Xcode project at prebuild.
// Sharing an album or song from Spotify, Apple Music, YouTube Music, Bandcamp or a web page opens a
// card that finds the album and sends it, all without leaving that app. See targets/share/.
const TARGET_NAME = 'RecordmendationsShare';
// The app's own floor (Expo SDK 58's, which prebuild writes for the app target): an extension
// missing from the share sheet on a phone the app runs on would fail with no sign at all.
const DEPLOYMENT_TARGET = '16.4';
const SOURCE_DIR = path.join(__dirname, '..', 'targets', 'share');
const SWIFT_FILES = ['ShareViewController.swift', 'SharedSession.swift', 'ShareApi.swift'].map((name) => ({ dir: SOURCE_DIR, name }));

// Every $(BUILD_SETTING) here needs its key present: Xcode substitutes during Info.plist processing
// but never adds a key the file leaves out. NSExtensionPrincipalClass is module-qualified, so
// PRODUCT_MODULE_NAME is pinned below: a class that doesn't resolve isn't a build error, the row just
// does nothing when tapped.
//
// The activation rule shows the row for a link (what Spotify and Apple Music share) or text (some
// apps share "Listen to X on Y: <link>" as text). The extension finds the link either way.
function shareInfoPlist() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleDevelopmentRegion</key>
	<string>$(DEVELOPMENT_LANGUAGE)</string>
	<key>CFBundleDisplayName</key>
	<string>Recordmendations</string>
	<key>CFBundleExecutable</key>
	<string>$(EXECUTABLE_NAME)</string>
	<key>CFBundleIdentifier</key>
	<string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
	<key>CFBundleInfoDictionaryVersion</key>
	<string>6.0</string>
	<key>CFBundleName</key>
	<string>$(PRODUCT_NAME)</string>
	<key>CFBundlePackageType</key>
	<string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
	<key>CFBundleShortVersionString</key>
	<string>$(MARKETING_VERSION)</string>
	<key>CFBundleVersion</key>
	<string>$(CURRENT_PROJECT_VERSION)</string>
	<key>NSExtension</key>
	<dict>
		<key>NSExtensionPointIdentifier</key>
		<string>com.apple.share-services</string>
		<key>NSExtensionPrincipalClass</key>
		<string>$(PRODUCT_MODULE_NAME).ShareViewController</string>
		<key>NSExtensionAttributes</key>
		<dict>
			<key>NSExtensionActivationRule</key>
			<dict>
				<key>NSExtensionActivationSupportsWebURLWithMaxCount</key>
				<integer>1</integer>
				<key>NSExtensionActivationSupportsTextWithMaxCount</key>
				<integer>1</integer>
			</dict>
		</dict>
	</dict>
</dict>
</plist>
`;
}

// The App Group is the one thing this process shares with the app (as a Keychain access group).
function shareEntitlements() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>com.apple.security.application-groups</key>
	<array>
		<string>${APP_GROUP_ID}</string>
	</array>
</dict>
</plist>
`;
}

const withShareExtension = (config) =>
  withXcodeProject(config, (mod) => {
    addAppExtensionTarget({
      project: mod.modResults,
      platformProjectRoot: mod.modRequest.platformProjectRoot,
      targetName: TARGET_NAME,
      bundleIdentifier: `${config.ios?.bundleIdentifier}.${TARGET_NAME}`,
      deploymentTarget: DEPLOYMENT_TARGET,
      sourceFiles: SWIFT_FILES,
      infoPlist: shareInfoPlist(),
      entitlements: shareEntitlements(),
      frameworks: ['UIKit.framework', 'Foundation.framework', 'Security.framework'],
      extraBuildSettings: { PRODUCT_MODULE_NAME: TARGET_NAME },
    });
    return mod;
  });

module.exports = withShareExtension;
