import Foundation

// The few API calls the share card makes, with the shapes it reads (shared/types.ts has the full
// ones). Errors carry the server's own message, written for a person, or one of ours.
struct ShareApi {
  let base: URL
  let token: String

  /// One track of an album (shared/types.ts Track); `key` is trackKey there.
  struct Track: Decodable {
    let disc: Int
    let number: Int
    let title: String
    var key: String { "\(disc)-\(number)" }
  }
  struct Album: Decodable {
    let id: String
    /// "album", "episode", "video" or "mix" (shared/types.ts AlbumKind). For anything but an album,
    /// `artist` is the show, channel or uploader.
    let kind: String?
    let title: String
    let artist: String
    let year: Int?
    let artworkUrl: String?
    let trackCount: Int?
    let durationMs: Int?
    /// Empty for anything but an album. Optional so an older server still decodes.
    let tracks: [Track]?
    var isEpisode: Bool { kind == "episode" }
    /// "album", "episode", "video", "mix": how the card names it.
    var noun: String { kind ?? "album" }
    /// The group setting that takes it (shared/types.ts shareKindOf).
    var shareKind: String { kind == "episode" ? "episodes" : kind == "video" || kind == "mix" ? "videos" : "albums" }
  }
  struct Person: Decodable {
    let id: String
    let name: String
  }
  struct Group: Decodable {
    let id: String
    let name: String
    let members: [Person]
    /// "each" or "club" (shared/types.ts GroupMode). Optional so an older server still decodes.
    let mode: String?
    var isClub: Bool { mode == "club" }
    /// What the group takes: "albums", "episodes", "videos" (GroupShares). Missing means albums.
    let shares: [String]?
    /// groupTakes in shared/types.ts.
    func takes(_ album: Album) -> Bool {
      (shares ?? ["albums"]).contains(album.shareKind)
    }
  }
  struct Me: Decodable {
    let id: String
  }
  /// A pick the sender has lined up (shared/types.ts QueuedRec), next up first in each group.
  struct Queued: Decodable {
    let id: String
    let groupId: String
    let album: Album
    let to: Person?
    /// Whoever has it already: a pick that has started going out can't be replaced.
    let deliveredTo: [Person]
    /// Picked for one person before everyone in the club got the same pick: it won't go out unless its
    /// sender sends it to everyone, in the app. Optional so an older server still decodes.
    let held: Bool?
  }
  struct Sent: Decodable {
    let id: String
    let deliveredNow: Bool
    /// Whether it took the place of the pick named in `replaces`. Optional so an older server still decodes.
    let replaced: Bool?
    /// When it goes out, for one that didn't go out just now. Optional so an older server still decodes.
    let queuedNote: String?
  }
  private struct ErrorBody: Decodable {
    let error: String
  }

  struct Failure: Error {
    let message: String
    /// The session ran out: the card asks them to sign in again in the app.
    var signedOut = false
  }

  func resolve(link: String) async throws -> Album { try await call("POST", "/albums/resolve", ["url": link]) }
  func groups() async throws -> [Group] { try await call("GET", "/groups") }
  func me() async throws -> Me { try await call("GET", "/me") }
  func queue() async throws -> [Queued] { try await call("GET", "/queue") }
  func send(groupId: String, albumId: String, to: String?, note: String, meaning: String, favoriteTracks: [String], wrap: String, replaces: String?) async throws -> Sent {
    try await call("POST", "/recs", ["groupId": groupId, "albumId": albumId, "toUserId": to ?? NSNull(), "note": note, "meaning": meaning, "favoriteTracks": favoriteTracks, "wrap": wrap, "replaces": replaces ?? NSNull()])
  }

  private func call<T: Decodable>(_ method: String, _ path: String, _ body: [String: Any]? = nil) async throws -> T {
    var request = URLRequest(url: base.appendingPathComponent(String(path.dropFirst())))
    request.httpMethod = method
    request.timeoutInterval = 20
    request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    if let body { request.httpBody = try JSONSerialization.data(withJSONObject: body) }
    let data: Data
    let response: URLResponse
    do {
      (data, response) = try await URLSession.shared.data(for: request)
    } catch {
      throw Failure(message: "Couldn't reach Recordmendations. Check your connection and try again.")
    }
    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
    guard (200..<300).contains(status) else {
      let message = (try? JSONDecoder().decode(ErrorBody.self, from: data))?.error ?? "Something went wrong. Try again in a minute."
      throw Failure(message: message, signedOut: status == 401)
    }
    do {
      return try JSONDecoder().decode(T.self, from: data)
    } catch {
      throw Failure(message: "Something went wrong. Try again in a minute.")
    }
  }
}
