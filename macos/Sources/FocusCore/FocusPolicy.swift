import Foundation

public enum FocusProfile: String, Codable, CaseIterable, Identifiable {
    case deepWork = "DEEP_WORK", workday = "WORKDAY", meeting = "MEETING", writing = "WRITING", development = "DEVELOPMENT"
    public var id: String { rawValue }
    public var label: String {
        switch self {
        case .deepWork: return "Deep work"
        case .workday: return "Workday"
        case .meeting: return "Meeting"
        case .writing: return "Writing"
        case .development: return "Development"
        }
    }
    public var defaultMinutes: Int {
        switch self { case .workday: return 120; case .meeting: return 50; default: return 90 }
    }
}

public struct FocusSession: Codable, Equatable, Identifiable {
    public let id: UUID
    public let profile: FocusProfile
    public let startedAt: Date
    public let endsAt: Date
    public let startedUptime: TimeInterval
    public let endsUptime: TimeInterval
    public let task: String
    public let hideApps: Bool
    public let requestSystemFocus: Bool

    public init?(profile: FocusProfile, minutes: Int, task: String, hideApps: Bool, requestSystemFocus: Bool, now: Date, uptime: TimeInterval) {
        guard FocusPolicy.validMinutes(minutes), uptime.isFinite, uptime >= 0 else { return nil }
        id = UUID(); self.profile = profile; startedAt = now
        endsAt = now.addingTimeInterval(Double(minutes) * 60)
        startedUptime = uptime; endsUptime = uptime + Double(minutes) * 60
        self.task = String(task.trimmingCharacters(in: .whitespacesAndNewlines).prefix(240))
        self.hideApps = hideApps; self.requestSystemFocus = requestSystemFocus
    }
    public func remaining(now: Date, uptime: TimeInterval) -> TimeInterval {
        guard uptime.isFinite, uptime >= startedUptime else { return 0 }
        return max(0, min(endsAt.timeIntervalSince(now), endsUptime - uptime))
    }
    public func elapsedMinutes(now: Date, uptime: TimeInterval) -> Int {
        guard uptime.isFinite, uptime >= startedUptime else { return 0 }
        let elapsed = max(0, min(endsAt.timeIntervalSince(startedAt), now.timeIntervalSince(startedAt), uptime - startedUptime))
        return Int(elapsed / 60)
    }
}

public struct FocusRecord: Codable, Identifiable {
    public let id: UUID
    public let profile: FocusProfile
    public let startedAt: Date
    public let minutes: Int
    public let outcome: String
    public init(session: FocusSession, now: Date, uptime: TimeInterval, outcome: String) {
        id = session.id; profile = session.profile; startedAt = session.startedAt
        minutes = session.elapsedMinutes(now: now, uptime: uptime); self.outcome = outcome
    }
}

public enum FocusPolicy {
    public static let presets = [25, 50, 90, 120]
    public static func validMinutes(_ n: Int) -> Bool { (5...240).contains(n) }
    // Keep system, emergency and recovery applications available.
    public static func canHide(_ bundleID: String) -> Bool {
        let id = bundleID.lowercased()
        guard !id.isEmpty, !id.hasPrefix("com.apple."), !id.hasPrefix("org.tukutuku.jakeos") else { return false }
        let protected = ["com.googlecode.iterm2", "com.microsoft.vscode", "com.microsoft.teams", "us.zoom.xos"]
        return !protected.contains(id)
    }
    public static func countdown(_ seconds: TimeInterval) -> String {
        let n = Int(max(0, min(86400, seconds.isFinite ? ceil(seconds) : 0)))
        return String(format: "%02d:%02d:%02d", n / 3600, (n % 3600) / 60, n % 60)
    }
}
