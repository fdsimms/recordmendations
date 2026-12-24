import Foundation
import Security

// Who's signed in, as the app left it: the app keeps its session in a Keychain item shared through
// the App Group (src/lib/storage.ts writes it with expo-secure-store). These must match that call:
// expo-secure-store names the service "<keychainService>:no-auth" and stores the key, as UTF-8 data,
// in both kSecAttrAccount and kSecAttrGeneric (node_modules/expo-secure-store/ios/SecureStoreModule.swift).
enum SharedSession {
  // Must match APP_GROUP_ID in plugins/withAppGroup.js and APP_GROUP in src/lib/storage.ts.
  static let appGroup = "group.com.fdsimms.recordmendations"
  private static let service = "recordmendations.shared:no-auth"

  /// The session token, or nil when nobody is signed in on this phone.
  static var token: String? { read("rec.session") }
  /// The API's address the app was built with (EXPO_PUBLIC_API_URL).
  static var apiURL: URL? { read("rec.apiUrl").flatMap(URL.init(string:)) }

  /// The wrapping chosen last in the app (src/lib/lastWrap.ts), or nil when they haven't chosen any.
  static var lastWrap: String? { read("rec.wrap") }

  private static func read(_ key: String) -> String? {
    let account = Data(key.utf8)
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
      kSecAttrGeneric as String: account,
      kSecAttrAccessGroup as String: appGroup,
      kSecMatchLimit as String: kSecMatchLimitOne,
      kSecReturnData as String: true,
    ]
    var item: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
    let value = String(data: data, encoding: .utf8)
    return value?.isEmpty == false ? value : nil
  }
}
