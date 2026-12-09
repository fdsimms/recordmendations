import ExpoModulesCore
import MusicKit

/// What the person has been playing in Apple Music (src/lib/appleMusic.ts). It asks iOS for
/// permission to use their music, then sends two read-only requests to Apple's own API and hands
/// back Apple's reply untouched: TypeScript reads it (shared/appleMusic.ts, which is tested), so
/// this file decides nothing. MusicKit adds the developer token and the person's token to each
/// request itself, which needs the MusicKit App Service turned on for the app's ID in the developer
/// portal and NSAppleMusicUsageDescription in app.json. Nothing here sends anything to our server.
public class AppleMusicModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AppleMusic")

    /// "authorized", "denied", "restricted" or "notDetermined". Asks nothing.
    Function("status") { () -> String in
      return statusName(MusicAuthorization.currentStatus)
    }

    /// Shows iOS's permission prompt the first time, then answers as `status` does.
    AsyncFunction("authorize") { (promise: Promise) in
      Task {
        promise.resolve(statusName(await MusicAuthorization.request()))
      }
    }

    /// Apple's reply, as text, for one of the two paths in shared/appleMusic.ts. Any other path is
    /// refused, so this can't be pointed at the rest of the person's library.
    AsyncFunction("fetch") { (path: String, promise: Promise) in
      guard MusicAuthorization.currentStatus == .authorized else {
        promise.reject("E_NOT_AUTHORIZED", "Apple Music hasn't been allowed to share what you play.")
        return
      }
      guard allowedPaths.contains(where: { path.hasPrefix($0) }), let url = URL(string: "https://api.music.apple.com" + path) else {
        promise.reject("E_BAD_PATH", "That isn't a request this app makes.")
        return
      }
      Task {
        do {
          let response = try await MusicDataRequest(urlRequest: URLRequest(url: url)).response()
          promise.resolve(String(decoding: response.data, as: UTF8.self))
        } catch {
          promise.reject("E_APPLE_MUSIC", error.localizedDescription)
        }
      }
    }
  }
}

private let allowedPaths = ["/v1/me/history/heavy-rotation", "/v1/me/recent/played"]

private func statusName(_ status: MusicAuthorization.Status) -> String {
  switch status {
  case .authorized: return "authorized"
  case .denied: return "denied"
  case .restricted: return "restricted"
  case .notDetermined: return "notDetermined"
  @unknown default: return "denied"
  }
}
