const { withEntitlementsPlist } = require('@expo/config-plugins');

// The App Group the app and the share extension (targets/share) both belong to. It's used as a
// Keychain access group: the app keeps the session there (src/lib/storage.ts), so the extension can
// send an album as the person who's signed in. Must match APP_GROUP in src/lib/storage.ts and
// appGroup in targets/share/SharedSession.swift.
const APP_GROUP_ID = 'group.com.fdsimms.recordmendations';

const withAppGroup = (config) =>
  withEntitlementsPlist(config, (mod) => {
    const existing = mod.modResults['com.apple.security.application-groups'] ?? [];
    if (!existing.includes(APP_GROUP_ID)) {
      mod.modResults['com.apple.security.application-groups'] = [...existing, APP_GROUP_ID];
    }
    return mod;
  });

module.exports = withAppGroup;
module.exports.APP_GROUP_ID = APP_GROUP_ID;
