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
          guard let loaded = try await loadAlbum(albumId) else {
            promise.reject("E_NOT_FOUND", "Apple Music doesn't have that album.")
            return
          }
          guard let tracks = loaded.tracks, tracks.indices.contains(index) else {
            promise.reject("E_NOT_FOUND", "Apple Music doesn't list that song.")
            return
          }
          let player = ApplicationMusicPlayer.shared
          player.queue = ApplicationMusicPlayer.Queue(album: loaded, startingAt: tracks[index])
          PlaybackInfo.start(albumId, loaded)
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

    /// What to go on to when the album that's on ends, in order, so it carries on with the phone locked and
    /// this app asleep. Answers with the ones it will play: up to the first Apple Music doesn't have.
    AsyncFunction("setNext") { (albumIds: [String], promise: Promise) in
      // One at a time and in the order asked, since each changes what the last one left.
      let before = UpNext.work
      let start = PlaybackInfo.starts
      UpNext.work = Task {
        await before?.value
        do {
          promise.resolve(try await UpNext.set(albumIds, start: start))
        } catch {
          promise.reject("E_QUEUE", error.localizedDescription)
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
      PlaybackInfo.stop()
    }

    /// Jumps to a place in the current song, in seconds.
    Function("seek") { (seconds: Double) -> Void in
      ApplicationMusicPlayer.shared.playbackTime = seconds
    }

    /// Where the player is now. `albumId` is the album it's on (one started here, or one it went on to from
    /// `setNext`), or "" when nothing is queued, so a screen can tell whether what's playing is its own album. The app polls this twice a second
    /// while a player is on screen.
    Function("playerState") { () -> [String: Any] in
      let player = ApplicationMusicPlayer.shared
      let entry = player.queue.currentEntry
      var duration = 0.0
      if case .song(let song)? = entry?.item { duration = song.duration ?? 0 }
      let time = player.playbackTime
      return [
        "albumId": entry.map { PlaybackInfo.nowOn($0) } ?? "",
        "playing": player.state.playbackStatus == .playing,
        "position": time.isNaN ? 0.0 : time,
        "duration": duration,
        "title": entry?.title ?? "",
      ]
    }
  }
}

/// The album with its songs, or nil when Apple Music doesn't have it.
private func loadAlbum(_ albumId: String) async throws -> Album? {
  let request = MusicCatalogResourceRequest<Album>(matching: \.id, equalTo: MusicItemID(albumId))
  return try await request.response().items.first?.with([.tracks])
}

/// Which of the albums it was given the player is on, which it doesn't tell us: it only knows its songs.
/// Read from the app's thread and written from the ones that load albums, so everything goes through the lock.
private enum PlaybackInfo {
  private static let lock = NSLock()
  private static var albumId = ""
  private static var bySong: [String: String] = [:]
  private static var byTitle: [String: String] = [:]
  private static var count = 0

  /// Goes up each time an album is started or everything is stopped.
  static var starts: Int { lock.withLock { count } }

  static func start(_ id: String, _ album: Album) {
    lock.withLock {
      count += 1
      albumId = id
      bySong = [:]
      byTitle = [:]
      learn(id, album)
    }
  }

  static func add(_ id: String, _ album: Album) {
    lock.withLock { learn(id, album) }
  }

  static func stop() {
    lock.withLock {
      count += 1
      albumId = ""
      bySong = [:]
      byTitle = [:]
    }
  }

  /// The album this entry is from, or the last one known while the player is still finding the song.
  static func nowOn(_ entry: MusicPlayer.Queue.Entry) -> String {
    lock.withLock {
      albumId = find(entry) ?? albumId
      return albumId
    }
  }

  static func album(of entry: MusicPlayer.Queue.Entry) -> String? {
    lock.withLock { find(entry) }
  }

  private static func learn(_ id: String, _ album: Album) {
    for track in album.tracks ?? [] { bySong[track.id.rawValue] = id }
    byTitle[album.title] = id
  }

  private static func find(_ entry: MusicPlayer.Queue.Entry) -> String? {
    guard let item = entry.item else {
      return entry.transientItem.flatMap { bySong[$0.id.rawValue] }
    }
    if let id = bySong[item.id.rawValue] { return id }
    // Apple can play its own substitute for a song, which has another id.
    if case .song(let song) = item, let title = song.albumTitle { return byTitle[title] }
    return nil
  }
}

/// The albums waiting after the one that's on, in Apple Music's own queue. Not yet tried on a phone: Apple's
/// docs give `entries` a setter and `insert` a tail, but not whether taking entries away is heard, so it's
/// only done when the order has changed.
private enum UpNext {
  static var work: Task<Void, Never>?

  static func set(_ albumIds: [String], start: Int) async throws -> [String] {
    var albums: [Album] = []
    for id in albumIds {
      guard let album = try await loadAlbum(id), album.tracks?.isEmpty == false else { break }
      albums.append(album)
    }
    let queue = ApplicationMusicPlayer.shared.queue
    // Another album was started, or this stopped, while they loaded.
    guard PlaybackInfo.starts == start, let current = queue.currentEntry, let at = queue.entries.firstIndex(where: { $0.id == current.id }) else { return [] }

    var want = Array(zip(albumIds, albums))
    var on = PlaybackInfo.nowOn(current)
    // It may have gone on to one of them since it was asked.
    if let here = want.firstIndex(where: { $0.0 == on }) { want.removeSubrange(...here) }

    // Past the rest of this album, and whichever of the ones after it are already right.
    var kept = 0
    var end = queue.entries.index(after: at)
    while end < queue.entries.endIndex {
      let album = PlaybackInfo.album(of: queue.entries[end]) ?? on
      if album != on {
        guard kept < want.count, want[kept].0 == album else { break }
        kept += 1
        on = album
      }
      end = queue.entries.index(after: end)
    }
    if end < queue.entries.endIndex { queue.entries.removeSubrange(end..<queue.entries.endIndex) }

    for (id, album) in want.dropFirst(kept) {
      guard PlaybackInfo.starts == start, let tracks = album.tracks else { break }
      PlaybackInfo.add(id, album)
      try await queue.insert(tracks, position: .tail)
      kept += 1
    }
    return want.prefix(kept).map { $0.0 }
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
