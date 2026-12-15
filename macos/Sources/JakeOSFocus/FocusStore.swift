import AppKit
import Combine
import Foundation
import FocusCore

final class FocusStore: ObservableObject {
    @Published private(set) var session: FocusSession?
    @Published private(set) var remaining: TimeInterval = 0
    @Published private(set) var history: [FocusRecord] = []
    @Published private(set) var blockedApps: [String: String] = [:]
    @Published private(set) var interruptions = 0
    @Published private(set) var status = "Ready"
    @Published private(set) var systemStatus = "System Focus not requested"
    private let defaults = UserDefaults.standard
    private let shortcuts = ShortcutRunner()
    private var timer: Timer?
    private var observers: [NSObjectProtocol] = []
    private var lastHidden: (String, Date)?
    private let center = NSWorkspace.shared.notificationCenter

    init() {
        history = decode([FocusRecord].self, "history") ?? []
        blockedApps = defaults.dictionary(forKey: "blockedApps") as? [String: String] ?? [:]
        blockedApps = blockedApps.filter { FocusPolicy.canHide($0.key) }
        // Never resume enforcement after an unclean termination, even if deadline is future.
        // Native Focus must have its own expiry, independent of this process.
        if decode(FocusSession.self, "active") != nil {
            // The time spent focused before an unclean exit is unknown; do not inflate history.
            status = "Previous session interrupted. Check Control Centre for remaining system Focus."
        }
        defaults.removeObject(forKey: "active")
        observers.append(center.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { [weak self] note in
            self?.applicationActivated(note)
        })
        observers.append(center.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in self?.tick() })
        observers.append(center.addObserver(forName: NSWorkspace.sessionDidResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
            self?.end(outcome: "user session inactive")
        })
        timer = Timer(timeInterval: 1, repeats: true) { [weak self] _ in self?.tick() }
        RunLoop.main.add(timer!, forMode: .common)
    }
    deinit {
        timer?.invalidate()
        observers.forEach { center.removeObserver($0) }
    }
    private func decode<T: Decodable>(_ type: T.Type, _ key: String) -> T? {
        guard let data = defaults.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }
    private func save<T: Encodable>(_ value: T, _ key: String) {
        if let data = try? JSONEncoder().encode(value) { defaults.set(data, forKey: key) }
    }
    func chooseApp() {
        guard session == nil else { return }
        let picker = NSOpenPanel()
        picker.directoryURL = URL(fileURLWithPath: "/Applications", isDirectory: true)
        picker.allowedFileTypes = ["app"]; picker.allowsMultipleSelection = true
        picker.canChooseFiles = true; picker.canChooseDirectories = false
        picker.prompt = "Add"
        guard picker.runModal() == .OK else { return }
        for url in picker.urls {
            guard let id = Bundle(url: url)?.bundleIdentifier, FocusPolicy.canHide(id) else {
                status = "Protected or unrecognised application skipped."; continue
            }
            blockedApps[id] = url.deletingPathExtension().lastPathComponent
        }
        defaults.set(blockedApps, forKey: "blockedApps")
    }
    func removeApp(_ id: String) {
        guard session == nil else { return }
        blockedApps.removeValue(forKey: id); defaults.set(blockedApps, forKey: "blockedApps")
    }
    func start(profile: FocusProfile, minutes: Int, task: String, hideApps: Bool, systemFocus: Bool) {
        guard session == nil, !shortcuts.isRunning else { status = "Finish the previous shortcut or session first."; return }
        guard let next = FocusSession(profile: profile, minutes: minutes, task: task, hideApps: hideApps,
                                     requestSystemFocus: systemFocus, now: Date(), uptime: ProcessInfo.processInfo.systemUptime) else {
            status = "Choose 5–240 minutes."; return
        }
        // Persist only a task-free recovery marker; task text lives in memory.
        if let recovery = FocusSession(profile: profile, minutes: minutes, task: "", hideApps: false,
                                       requestSystemFocus: systemFocus, now: next.startedAt, uptime: next.startedUptime) {
            save(recovery, "active")
        }
        session = next; interruptions = 0; lastHidden = nil; tick()
        status = hideApps ? "Selected app hiding enabled" : "Timer active"
        systemStatus = systemFocus ? "Requesting native Focus…" : "System Focus not requested"
        if systemFocus {
            shortcuts.start(until: next.endsAt) { [weak self] result in
                guard let self = self else { return }
                guard self.session?.id == next.id else {
                    self.systemStatus = "Shortcut finished after session ended. Check Control Centre."; return
                }
                self.systemStatus = result
            }
        }
        if hideApps, let app = NSWorkspace.shared.frontmostApplication { hideIfSelected(app) }
    }
    private func applicationActivated(_ note: Notification) {
        tick()
        if let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication { hideIfSelected(app) }
    }
    private func hideIfSelected(_ app: NSRunningApplication) {
        guard let s = session, s.hideApps,
              s.remaining(now: Date(), uptime: ProcessInfo.processInfo.systemUptime) > 0,
              let id = app.bundleIdentifier, blockedApps[id] != nil, FocusPolicy.canHide(id),
              app.processIdentifier != ProcessInfo.processInfo.processIdentifier else { return }
        let now = Date()
        if let last = lastHidden, last.0 == id, now.timeIntervalSince(last.1) < 0.5 { return }
        lastHidden = (id, now)
        if app.hide() { interruptions += 1; status = "Selected app hidden ((interruptions))" }
        else { status = "Could not hide selected app; use Screen Time." }
    }
    private func tick() {
        guard let s = session else { return }
        remaining = s.remaining(now: Date(), uptime: ProcessInfo.processInfo.systemUptime)
        if remaining <= 0 { end(outcome: "elapsed") }
    }
    private func record(_ s: FocusSession, outcome: String) {
        history.insert(FocusRecord(session: s, now: Date(), uptime: ProcessInfo.processInfo.systemUptime, outcome: outcome), at: 0)
        history = Array(history.prefix(50)); save(history, "history")
    }
    func end(outcome: String = "ended") {
        guard let s = session else { return }
        session = nil; remaining = 0
        defaults.removeObject(forKey: "active")
        record(s, outcome: outcome)
        shortcuts.cancel()
        status = "Focus ended. App hiding stopped."
        // Never automatically disable a system Focus that may have been changed manually.
        systemStatus = s.requestSystemFocus ? "Check Control Centre to turn off JakeOS Work Focus early. Scheduled expiry remains." : "System Focus unchanged"
    }
    func clearHistory() { guard session == nil else { return }; history = []; defaults.removeObject(forKey: "history") }
}
