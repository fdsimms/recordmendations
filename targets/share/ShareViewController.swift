import UIKit

// "Recordmendations" in another app's share sheet. An album, song, podcast episode, YouTube video or
// mix shared from a service the server reads (shared/links.ts parseMusicLink lists them) is found
// (the server's /albums/resolve, the same call as the app's Send screen) and shown on a card: its
// cover, who it's for, which pick it replaces when the queue is full, a note, what it means to them,
// their favorite tracks, and Add to queue. Sending happens right here, as whoever is signed in
// to the app (SharedSession.swift), so there's no need to open the app. The app's own version of
// this card is src/screens/Compose.tsx: keep the two saying the same things.
@MainActor
class ShareViewController: UIViewController, UITextFieldDelegate {
  private static let noteMax = 280 // REC_NOTE_MAX in shared/types.ts
  private static let meaningMax = 500 // REC_MEANING_MAX in shared/types.ts
  private static let queueMax = 2 // QUEUE_MAX in shared/types.ts
  private static let dismissDelay: TimeInterval = 2.5

  // The app's colors (src/ui/theme.ts): plum ink buttons on cream, reversed in dark mode, and the
  // mint and pink highlights behind an album's title and artist.
  private static let primary = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0xF6EFE2) : UIColor(hex: 0x221C2E) }
  private static let onPrimary = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0x15111C) : UIColor(hex: 0xFBF6EC) }
  private static let paper = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0x201A29) : UIColor(hex: 0xFFFFFF) }
  private static let mint = UIColor(hex: 0x3DDBAE)
  private static let pink = UIColor(hex: 0xF08CFF)
  private static let highlightInk = UIColor(hex: 0x221C2E)
  private static let accent = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0xEE8BFF) : UIColor(hex: 0xA12BB0) }

  private let card = UIView()
  /// Holds the card's contents: with the keyboard up there isn't always room for all of them.
  private let scroll = UIScrollView()
  private let stack = UIStackView()

  private var api: ShareApi?
  private var album: ShareApi.Album?
  private var groups: [ShareApi.Group] = []
  private var meId = ""
  private var groupId: String?
  private var toId: String?
  private var queue: [ShareApi.Queued] = []
  /// The pick this one takes the place of, when the queue is full: nothing until they choose one.
  private var replacingId: String?
  private let note = UITextField()
  private let meaning = UITextField()
  /// The sender's favorite tracks, as trackKeys; kept here so changing group (which redraws the card) keeps them.
  private var favorites = Set<String>()
  /// What it arrives wrapped in: the same choices, by the same names, as the app's (shared/wrap.ts).
  private static let wraps = [(id: "paper", name: "Wrapping paper"), (id: "mailer", name: "Record mailer")]
  private var wrap = ShareViewController.wraps.first { $0.id == SharedSession.lastWrap } ?? ShareViewController.wraps[0]
  private let errorLabel = UILabel()
  private var sendButton: UIButton?

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = UIColor.black.withAlphaComponent(0.4)
    setUpCard()
    guard let token = SharedSession.token, let base = SharedSession.apiURL else {
      showMessage(title: "Sign in to Recordmendations first", detail: "Open the app and sign in, then share the album again.")
      return
    }
    api = ShareApi(base: base, token: token)
    showLoading()
    Task { await load() }
  }

  // MARK: - Finding the album

  private func load() async {
    guard let api else { return }
    guard let link = await sharedLink() else {
      showMessage(title: "There's no link to send", detail: "Share an album, song, podcast episode, video or mix from a supported app like Spotify, Apple Music, Apple Podcasts or YouTube, and Recordmendations finds it.")
      return
    }
    do {
      async let found = api.resolve(link: link)
      async let mine = api.groups()
      async let me = api.me()
      async let lined = api.queue()
      let (a, g, m) = try await (found, mine, me)
      // Without it the card still works: a full queue is refused when they send, and `failed` asks again.
      queue = (try? await lined) ?? []
      album = a
      // Only the groups that take this kind of pick (as Compose.tsx filters them).
      groups = g.filter { $0.takes(a) }
      meId = m.id
      guard let first = groups.first else {
        if g.isEmpty {
          showMessage(title: "Start a club first", detail: "Albums go to the people in a club. Open Recordmendations to start one and invite them.")
        } else {
          showMessage(
            title: "None of your clubs take \(a.shareKind == "episodes" ? "podcast episodes" : a.shareKind == "videos" ? "videos and mixes" : "albums")",
            detail: "Whoever started a club can change what it shares on the club's page, under \"Shareables\"."
          )
        }
        return
      }
      groupId = first.id
      pickDefaultRecipient()
      showForm()
    } catch let failure as ShareApi.Failure {
      showMessage(
        title: failure.signedOut ? "Sign in to Recordmendations again" : "Couldn't find that",
        detail: failure.signedOut ? "Open the app and sign in, then share the album again." : failure.message
      )
    } catch {
      showMessage(title: "Couldn't find that", detail: "Something went wrong. Try again in a minute.")
    }
  }

  /// The first web link among what was shared: a URL, or one inside shared text ("Listen to X on Y: https://...").
  private func sharedLink() async -> String? {
    let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
    for provider in providers where provider.hasItemConformingToTypeIdentifier("public.url") {
      if let url = try? await provider.loadItem(forTypeIdentifier: "public.url", options: nil) as? URL, url.scheme?.hasPrefix("http") == true {
        return url.absoluteString
      }
    }
    for provider in providers where provider.hasItemConformingToTypeIdentifier("public.plain-text") {
      if let text = try? await provider.loadItem(forTypeIdentifier: "public.plain-text", options: nil) as? String, let link = Self.firstLink(in: text) {
        return link
      }
    }
    return nil
  }

  private static func firstLink(in text: String) -> String? {
    let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue)
    let range = NSRange(text.startIndex..., in: text)
    return detector?.matches(in: text, range: range).compactMap { $0.url }.first { $0.scheme?.hasPrefix("http") == true }?.absoluteString
  }

  private var group: ShareApi.Group? { groups.first { $0.id == groupId } }
  private var others: [ShareApi.Person] { group?.members.filter { $0.id != meId } ?? [] }

  /// In a pair there's one person to send to; in a bigger group, everyone (as in the app). An album
  /// club's picks always go to everyone.
  private func pickDefaultRecipient() {
    toId = group?.isClub == false && others.count == 1 ? others[0].id : nil
  }

  /// The picks lined up in this group that a new one could replace (linedUpIn in src/lib/queue.ts).
  private var linedUp: [ShareApi.Queued] { queue.filter { $0.groupId == groupId && $0.deliveredTo.isEmpty } }
  private var isFull: Bool { linedUp.count >= Self.queueMax }
  private var replacing: ShareApi.Queued? { isFull ? linedUp.first { $0.id == replacingId } : nil }

  // MARK: - Sending

  private func send() {
    guard let api, let album, let groupId else { return }
    errorLabel.isHidden = true
    setBusy(true)
    let text = (note.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    let meant = (meaning.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    // In album order, as the app sends them.
    let loved = (album.tracks ?? []).map { $0.key }.filter { favorites.contains($0) }
    let who = toId.flatMap { id in others.first { $0.id == id }?.name }
    let club = group?.isClub == true
    let groupName = group?.name ?? "the club"
    let noun = album.noun
    let picked = "\(album.title), \(album.artist)"
    let old = replacing
    let wrapId = wrap.id
    Task {
      do {
        let sent = try await api.send(groupId: groupId, albumId: album.id, to: toId, note: text, meaning: meant, favoriteTracks: loved, wrap: wrapId, replaces: old?.id)
        let gone = sent.replaced == true ? old.map { "It replaced \($0.album.title)." } : nil
        // The server says when it goes out. An older one doesn't, and then the title says enough.
        let queued = [gone, sent.queuedNote].compactMap { $0 }.joined(separator: " ")
        if club {
          showDone(
            title: sent.deliveredNow ? "Sent" : "Added to your picks",
            detail: sent.deliveredNow ? "It's today's \(noun) in \(groupName)." : queued,
            picked: picked,
            seeInApp: !sent.deliveredNow
          )
        } else {
          showDone(
            title: sent.deliveredNow ? "Sent" : "Added to your queue",
            detail: sent.deliveredNow
              ? (who.map { "It's \($0)'s \(noun) for today." } ?? "It's today's \(noun) for whoever didn't have one yet.")
              : queued,
            picked: picked,
            seeInApp: !sent.deliveredNow
          )
        }
      } catch let failure as ShareApi.Failure {
        await failed(failure.message)
      } catch {
        await failed("Something went wrong. Try again in a minute.")
      }
    }
  }

  /// Says why it wasn't sent. It may be because the queue moved on since the card opened (the pick to
  /// replace went out, or another was added in the app), so the card is drawn again if it did.
  private func failed(_ message: String) async {
    setBusy(false)
    showError(message)
    guard let api, let fresh = try? await api.queue() else { return }
    let before = linedUp.map { $0.id }
    queue = fresh
    guard linedUp.map({ $0.id }) != before else { return }
    showForm()
    showError(message)
  }

  private func showError(_ message: String) {
    errorLabel.text = message
    errorLabel.isHidden = false
  }

  func textField(_ textField: UITextField, shouldChangeCharactersIn range: NSRange, replacementString string: String) -> Bool {
    let current = textField.text ?? ""
    guard let r = Range(range, in: current) else { return true }
    return current.replacingCharacters(in: r, with: string).count <= (textField === meaning ? Self.meaningMax : Self.noteMax)
  }

  func textFieldShouldReturn(_ textField: UITextField) -> Bool {
    textField.resignFirstResponder()
    return true
  }

  // MARK: - The card

  private func setUpCard() {
    card.translatesAutoresizingMaskIntoConstraints = false
    card.backgroundColor = Self.paper
    card.layer.cornerRadius = 22
    card.layer.cornerCurve = .continuous
    stack.axis = .vertical
    stack.spacing = 14
    stack.translatesAutoresizingMaskIntoConstraints = false
    scroll.translatesAutoresizingMaskIntoConstraints = false
    scroll.alwaysBounceVertical = false
    scroll.addSubview(stack)
    card.addSubview(scroll)
    view.addSubview(card)
    // As tall as what's in it, until that's more than the screen has room for: then it scrolls.
    let fits = scroll.heightAnchor.constraint(equalTo: scroll.contentLayoutGuide.heightAnchor)
    fits.priority = .defaultHigh
    NSLayoutConstraint.activate([
      card.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
      card.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
      // Above the keyboard while the note is being typed, at the bottom otherwise.
      card.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor, constant: -16),
      card.topAnchor.constraint(greaterThanOrEqualTo: view.safeAreaLayoutGuide.topAnchor, constant: 16),
      card.widthAnchor.constraint(lessThanOrEqualToConstant: 560),
      scroll.topAnchor.constraint(equalTo: card.topAnchor, constant: 18),
      scroll.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -18),
      scroll.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
      scroll.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -18),
      stack.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor),
      stack.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor),
      stack.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor),
      stack.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor),
      stack.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor),
      fits,
    ])
    // The card gets shorter as the keyboard comes up, so the field being typed in can end up out of view.
    NotificationCenter.default.addObserver(self, selector: #selector(showTypedField), name: UIResponder.keyboardDidShowNotification, object: nil)
  }

  @objc private func showTypedField() {
    guard let field = [note, meaning].first(where: { $0.isFirstResponder }) else { return }
    scroll.scrollRectToVisible(field.convert(field.bounds, to: scroll).insetBy(dx: 0, dy: -8), animated: true)
  }

  private func clearCard() {
    for view in stack.arrangedSubviews {
      stack.removeArrangedSubview(view)
      view.removeFromSuperview()
    }
  }

  private func label(_ text: String, style: UIFont.TextStyle, color: UIColor = .label, lines: Int = 0, center: Bool = false) -> UILabel {
    let label = UILabel()
    label.text = text
    label.font = .preferredFont(forTextStyle: style)
    label.adjustsFontForContentSizeCategory = true
    label.textColor = color
    label.numberOfLines = lines
    label.textAlignment = center ? .center : .natural
    return label
  }

  /// A title or artist on its highlighter color, like the app's `Highlight`.
  private func highlighted(_ text: String, style: UIFont.TextStyle, color: UIColor) -> UIView {
    let l = label(text, style: style, color: Self.highlightInk, lines: 2)
    l.font = UIFont.preferredFont(forTextStyle: style).withWeight(.bold)
    let box = UIView()
    box.backgroundColor = color
    box.layer.cornerRadius = 4
    l.translatesAutoresizingMaskIntoConstraints = false
    box.addSubview(l)
    NSLayoutConstraint.activate([
      l.topAnchor.constraint(equalTo: box.topAnchor, constant: 1),
      l.bottomAnchor.constraint(equalTo: box.bottomAnchor, constant: -1),
      l.leadingAnchor.constraint(equalTo: box.leadingAnchor, constant: 5),
      l.trailingAnchor.constraint(equalTo: box.trailingAnchor, constant: -5),
    ])
    let row = UIStackView(arrangedSubviews: [box, UIView()])
    row.alignment = .leading
    return row
  }

  private func button(_ title: String, primary: Bool, action: @escaping () -> Void) -> UIButton {
    var config = primary ? UIButton.Configuration.filled() : UIButton.Configuration.gray()
    config.title = title
    config.cornerStyle = .capsule
    config.baseBackgroundColor = primary ? Self.primary : nil
    config.baseForegroundColor = primary ? Self.onPrimary : .label
    config.contentInsets = NSDirectionalEdgeInsets(top: 14, leading: 12, bottom: 14, trailing: 12)
    let b = UIButton(configuration: config, primaryAction: UIAction { _ in action() })
    b.titleLabel?.font = .preferredFont(forTextStyle: .headline)
    return b
  }

  /// One line of a `picker`'s menu. `detail` is a smaller second line.
  private struct Option {
    let title: String
    var detail: String? = nil
    let on: Bool
    let pick: () -> Void
  }

  /// A pull-down button showing the current choice ("For: Everyone"), its menu the options.
  private func picker(_ prefix: String, current: String, options: [Option]) -> UIButton {
    var config = UIButton.Configuration.gray()
    config.title = "\(prefix): \(current)"
    config.image = UIImage(systemName: "chevron.up.chevron.down")
    config.imagePlacement = .trailing
    config.imagePadding = 6
    config.cornerStyle = .capsule
    config.baseForegroundColor = .label
    let b = UIButton(configuration: config)
    b.menu = UIMenu(children: options.map { option in
      UIAction(title: option.title, subtitle: option.detail, state: option.on ? .on : .off) { _ in option.pick() }
    })
    b.showsMenuAsPrimaryAction = true
    b.contentHorizontalAlignment = .leading
    return b
  }

  private func favoritesTitle() -> String {
    favorites.isEmpty ? "My favorite tracks (optional)" : "My favorite tracks: \(favorites.count)"
  }

  /// A pull-down of the album's tracks, each a checkbox. The menu stays open while ticking, and the
  /// button's title says how many are picked.
  private func favoritesPicker(_ tracks: [ShareApi.Track]) -> UIButton {
    var config = UIButton.Configuration.gray()
    config.title = favoritesTitle()
    config.image = UIImage(systemName: "chevron.up.chevron.down")
    config.imagePlacement = .trailing
    config.imagePadding = 6
    config.cornerStyle = .capsule
    config.baseForegroundColor = .label
    let b = UIButton(configuration: config)
    b.menu = UIMenu(children: tracks.map { track in
      let action = UIAction(title: "\(track.number). \(track.title)", state: favorites.contains(track.key) ? .on : .off) { [weak self, weak b] action in
        guard let self else { return }
        if self.favorites.contains(track.key) {
          self.favorites.remove(track.key)
          action.state = .off
        } else {
          self.favorites.insert(track.key)
          action.state = .on
        }
        b?.configuration?.title = self.favoritesTitle()
      }
      action.attributes = .keepsMenuPresented
      return action
    })
    b.showsMenuAsPrimaryAction = true
    b.contentHorizontalAlignment = .leading
    return b
  }

  private func header() -> UIView {
    let cancel = UIButton(type: .system, primaryAction: UIAction(title: "Cancel") { [weak self] _ in self?.cancel() })
    cancel.tintColor = Self.accent
    cancel.contentHorizontalAlignment = .leading
    let title = label("Recordmendations", style: .headline, lines: 1, center: true)
    let row = UIStackView(arrangedSubviews: [cancel, title, UIView()])
    row.distribution = .fillProportionally
    row.alignment = .center
    cancel.widthAnchor.constraint(equalToConstant: 70).isActive = true
    row.arrangedSubviews[2].widthAnchor.constraint(equalToConstant: 70).isActive = true
    return row
  }

  private func showLoading() {
    clearCard()
    stack.addArrangedSubview(header())
    let spinner = UIActivityIndicatorView(style: .medium)
    spinner.startAnimating()
    let row = UIStackView(arrangedSubviews: [spinner, label("Finding it…", style: .body, color: .secondaryLabel)])
    row.spacing = 10
    row.alignment = .center
    let wrap = UIStackView(arrangedSubviews: [UIView(), row, UIView()])
    wrap.distribution = .equalCentering
    stack.addArrangedSubview(wrap)
  }

  private func showForm() {
    guard let album else { return }
    clearCard()
    stack.addArrangedSubview(header())

    // The album, so a wrong match is caught before it's sent.
    let cover = UIImageView(image: UIImage(systemName: "music.note"))
    cover.tintColor = .tertiaryLabel
    cover.backgroundColor = .secondarySystemBackground
    cover.contentMode = .scaleAspectFill
    cover.clipsToBounds = true
    cover.layer.cornerRadius = 8
    cover.translatesAutoresizingMaskIntoConstraints = false
    NSLayoutConstraint.activate([cover.widthAnchor.constraint(equalToConstant: 84), cover.heightAnchor.constraint(equalToConstant: 84)])
    if let art = album.artworkUrl, let url = URL(string: art) {
      Task {
        if let loaded = try? await URLSession.shared.data(from: url), let image = UIImage(data: loaded.0) {
          cover.image = image
        }
      }
    }
    let facts: [String?]
    switch album.kind {
    case "episode": facts = ["Podcast episode", album.durationMs.map { "\(max(1, $0 / 60_000)) min" }]
    case "video": facts = ["Video"]
    case "mix": facts = ["Mix"]
    default: facts = [album.year.map(String.init), album.trackCount.map { "\($0) \($0 == 1 ? "song" : "songs")" }]
    }
    let words = UIStackView(arrangedSubviews: [
      highlighted(album.title, style: .headline, color: Self.mint),
      highlighted(album.artist, style: .subheadline, color: Self.pink),
    ])
    for fact in facts.compactMap({ $0 }) {
      words.addArrangedSubview(label(fact, style: .footnote, color: .secondaryLabel))
    }
    words.axis = .vertical
    words.spacing = 5
    let albumRow = UIStackView(arrangedSubviews: [cover, words])
    albumRow.spacing = 14
    albumRow.alignment = .center
    stack.addArrangedSubview(albumRow)

    // Which group, when there's more than one, and who it's for.
    if groups.count > 1, let group {
      let options = groups.map { g in
        Option(title: g.name, on: g.id == groupId) { [weak self] in
          self?.groupId = g.id
          self?.pickDefaultRecipient()
          self?.showForm()
        }
      }
      stack.addArrangedSubview(picker("Club", current: group.name, options: options))
    }
    let people = others
    if let group, group.isClub {
      stack.addArrangedSubview(label("If you add it, it goes to everyone in \(group.name) on your next turn.", style: .subheadline, color: .secondaryLabel))
    } else if people.count > 1 {
      let current = toId.flatMap { id in people.first { $0.id == id }?.name } ?? "Everyone"
      let everyone = Option(title: "Everyone", on: toId == nil) { [weak self] in
        self?.toId = nil
        self?.showForm()
      }
      let options = [everyone] + people.map { p in
        Option(title: p.name, on: toId == p.id) { [weak self] in
          self?.toId = p.id
          self?.showForm()
        }
      }
      stack.addArrangedSubview(picker("For", current: current, options: options))
    } else if let only = people.first {
      // With a full queue, the line about it below already names them.
      if !isFull { stack.addArrangedSubview(label("For \(only.name)", style: .subheadline, color: .secondaryLabel)) }
    } else if let group {
      stack.addArrangedSubview(label("Nobody else is in \(group.name) yet. It'll wait in your queue until someone joins.", style: .subheadline, color: .secondaryLabel))
    }

    if isFull, let group { addReplacePicker(group, noun: album.noun) }

    note.placeholder = "Why they'll like it (optional)"
    note.borderStyle = .roundedRect
    note.font = .preferredFont(forTextStyle: .body)
    note.adjustsFontForContentSizeCategory = true
    note.returnKeyType = .done
    note.delegate = self
    stack.addArrangedSubview(note)

    meaning.placeholder = "What it means to me (optional)"
    meaning.borderStyle = .roundedRect
    meaning.font = .preferredFont(forTextStyle: .body)
    meaning.adjustsFontForContentSizeCategory = true
    meaning.returnKeyType = .done
    meaning.delegate = self
    stack.addArrangedSubview(meaning)

    if let tracks = album.tracks, !tracks.isEmpty {
      stack.addArrangedSubview(favoritesPicker(tracks))
    }

    let wrapOptions = Self.wraps.map { w in
      Option(title: w.name, on: w.id == wrap.id) { [weak self] in
        self?.wrap = w
        self?.showForm()
      }
    }
    stack.addArrangedSubview(picker("Wrapping", current: wrap.name, options: wrapOptions))

    errorLabel.font = .preferredFont(forTextStyle: .subheadline)
    errorLabel.textColor = .systemRed
    errorLabel.numberOfLines = 0
    errorLabel.isHidden = true
    stack.addArrangedSubview(errorLabel)

    let send = button("\(isFull ? "Replace and add" : "Add") to \(group?.isClub == true ? "my picks" : "queue")", primary: true) { [weak self] in self?.send() }
    sendButton = send
    send.isEnabled = canSend
    stack.addArrangedSubview(send)
  }

  private var canSend: Bool { !isFull || replacing != nil }

  /// With the queue full, this pick takes the place of one of those lined up (ReplacePick.tsx in the
  /// app). None is chosen to begin with, since the one chosen is deleted.
  private func addReplacePicker(_ group: ShareApi.Group, noun: String) {
    let name = !group.isClub && others.count == 1 ? others[0].name : group.name
    stack.addArrangedSubview(label("You already have \(Self.queueMax) lined up for \(name). This \(noun) takes the place of the one you choose.", style: .subheadline, color: .secondaryLabel))
    let nextUp = queue.first { $0.groupId == group.id && $0.held != true }?.id
    // The menu is in the order they go out, so where they're for different people, it says who instead.
    let sayWho = !group.isClub && others.count > 1
    let options = linedUp.map { pick in
      let detail = sayWho || pick.held == true ? "For \(pick.to?.name ?? "everyone")" : pick.id == nextUp ? "Next up" : "After that"
      return Option(title: pick.album.title, detail: detail, on: pick.id == replacing?.id) { [weak self] in
        self?.replacingId = pick.id
        self?.showForm()
      }
    }
    stack.addArrangedSubview(picker("Replace", current: replacing?.album.title ?? "Choose one", options: options))
    stack.addArrangedSubview(label("The one you replace won't go out, and anything you wrote about it is deleted.", style: .footnote, color: .secondaryLabel))
  }

  private func setBusy(_ busy: Bool) {
    sendButton?.configuration?.showsActivityIndicator = busy
    sendButton?.isEnabled = !busy && canSend
    note.isEnabled = !busy
    meaning.isEnabled = !busy
  }

  /// `picked` names what was found from the link, so a wrong match shows; `seeInApp` points a queued pick to where it waits (the Send tab's queue).
  private func showDone(title: String, detail: String, picked: String, seeInApp: Bool) {
    view.endEditing(true)
    clearCard()
    scroll.contentOffset = .zero
    let mark = UIImageView(image: UIImage(systemName: "checkmark.circle.fill"))
    mark.tintColor = Self.accent
    mark.contentMode = .scaleAspectFit
    mark.preferredSymbolConfiguration = UIImage.SymbolConfiguration(pointSize: 40)
    stack.addArrangedSubview(mark)
    stack.addArrangedSubview(label(title, style: .headline, center: true))
    stack.addArrangedSubview(label(detail, style: .subheadline, color: .secondaryLabel, center: true))
    stack.addArrangedSubview(label(picked, style: .footnote, color: .secondaryLabel, center: true))
    if seeInApp {
      stack.addArrangedSubview(label("See it under Send in the app.", style: .footnote, color: .secondaryLabel, center: true))
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.dismissDelay) { [weak self] in
      self?.extensionContext?.completeRequest(returningItems: nil)
    }
  }

  private func showMessage(title: String, detail: String) {
    clearCard()
    stack.addArrangedSubview(header())
    stack.addArrangedSubview(label(title, style: .headline, center: true))
    stack.addArrangedSubview(label(detail, style: .subheadline, color: .secondaryLabel, center: true))
    stack.addArrangedSubview(button("Close", primary: false) { [weak self] in self?.cancel() })
  }

  private func cancel() {
    extensionContext?.cancelRequest(withError: NSError(domain: NSCocoaErrorDomain, code: NSUserCancelledError))
  }
}

private extension UIColor {
  convenience init(hex: UInt32) {
    self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
  }
}

private extension UIFont {
  func withWeight(_ weight: UIFont.Weight) -> UIFont {
    let descriptor = fontDescriptor.addingAttributes([.traits: [UIFontDescriptor.TraitKey.weight: weight]])
    return UIFont(descriptor: descriptor, size: pointSize)
  }
}
