import ExpoModulesCore
import MusicKit

/// What the person has been playing in Apple Music, and playing an album for them
/// (src/lib/appleMusic.ts). It asks iOS for permission to use their music, then sends two read-only
/// requests to Apple's own API and hands back Apple's reply untouched: TypeScript reads it
/// (shared/appleMusic.ts, which is tested), so that part decides nothing. MusicKit adds the developer token and the person's token to each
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

    // ==== Playing an album ====
    // Apple's own app-scoped player (ApplicationMusicPlayer), so the person's subscription, the
    // lock screen and Now Playing work as they do anywhere. One player for the whole app: a second
    // album replaces the first. A person with no subscription ends up in playAlbum's catch.

    /// Replaces the queue with the album (an Apple Music catalog id) starting at its track `index`
    /// (0 is the first), `at` seconds into it, and plays it.
    AsyncFunction("playAlbum") { (albumId: String, index: Int, at: Double, promise: Promise) in
      guard MusicAuthorization.currentStatus == .authorized else {
        promise.reject("E_NOT_AUTHORIZED", "Apple Music hasn't been allowed.")
        return
      }
      Task {
        do {
          let request = MusicCatalogResourceRequest<Album>(matching: \.id, equalTo: MusicItemID(albumId))
          let response = try await request.response()
          guard let album = response.items.first else {
            promise.reject("E_NOT_FOUND", "Apple Music doesn't have that album.")
            return
          }
          let loaded = try await album.with([.tracks])
          guard let tracks = loaded.tracks, tracks.indices.contains(index) else {
            promise.reject("E_NOT_FOUND", "Apple Music doesn't list that song.")
            return
          }
          let player = ApplicationMusicPlayer.shared
          player.queue = ApplicationMusicPlayer.Queue(album: loaded, startingAt: tracks[index])
          PlaybackInfo.albumId = albumId
          if at > 0 {
            // Before it plays, so the song's start isn't heard first. playAppleAlbum checks that it took.
            try await player.prepareToPlay()
            player.playbackTime = at
          }
          try await player.play()
          promise.resolve(nil)
        } catch {
          promise.reject("E_PLAY", error.localizedDescription)
        }
      }
    }

    AsyncFunction("resume") { (promise: Promise) in
      Task {
        do {
          try await ApplicationMusicPlayer.shared.play()
          promise.resolve(nil)
        } catch {
          promise.reject("E_PLAY", error.localizedDescription)
        }
      }
    }

    /// 1 for the next song, -1 for the one before.
    AsyncFunction("skip") { (by: Int, promise: Promise) in
      Task {
        do {
          if by > 0 {
            try await ApplicationMusicPlayer.shared.skipToNextEntry()
          } else {
            try await ApplicationMusicPlayer.shared.skipToPreviousEntry()
          }
          promise.resolve(nil)
        } catch {
          promise.reject("E_PLAY", error.localizedDescription)
        }
      }
    }

    Function("pause") { () -> Void in
      ApplicationMusicPlayer.shared.pause()
    }

    Function("stop") { () -> Void in
      ApplicationMusicPlayer.shared.stop()
      PlaybackInfo.albumId = nil
    }

    /// Jumps to a place in the current song, in seconds.
    Function("seek") { (seconds: Double) -> Void in
      ApplicationMusicPlayer.shared.playbackTime = seconds
    }

    /// Where the player is now. `albumId` is the album this app started, or "" when nothing is queued,
    /// so a screen can tell whether what's playing is its own album. The app polls this twice a second
    /// while a player is on screen.
    Function("playerState") { () -> [String: Any] in
      let player = ApplicationMusicPlayer.shared
      let entry = player.queue.currentEntry
      var duration = 0.0
      if case .song(let song)? = entry?.item { duration = song.duration ?? 0 }
      let time = player.playbackTime
      return [
        "albumId": entry == nil ? "" : (PlaybackInfo.albumId ?? ""),
        "playing": player.state.playbackStatus == .playing,
        "position": time.isNaN ? 0.0 : time,
        "duration": duration,
        "title": entry?.title ?? "",
      ]
    }
  }
}

/// The album this app last started, which the player itself doesn't tell us.
private enum PlaybackInfo {
  static var albumId: String?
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
