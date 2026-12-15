import SwiftUI
import AppKit
import FocusCore

struct FocusView: View {
    @ObservedObject var store: FocusStore
    @State private var profile: FocusProfile = .deepWork
    @State private var minutes = "90"
    @State private var task = ""
    @State private var hideApps = false
    @State private var systemFocus = false
    @State private var confirmedSetup = false
    @State private var showEnd = false
    @State private var showClear = false
    @Environment(\.colorScheme) private var colorScheme
    private var accent: Color { colorScheme == .dark ? Color(red: 0.49,green: 0.80,blue: 0.88) : Color(red: 0,green: 0.408,blue: 0.506) }
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Image(systemName: "shield").foregroundColor(accent)
                    Text("Work Focus").font(.title2.weight(.semibold))
                    Spacer()
                    Button("JakeOS") { NSWorkspace.shared.open(URL(string:"https://jakeos.tukutuku.org")!) }
                }
                if let s = store.session {
                    Text(s.profile.label).font(.headline)
                    Text(FocusPolicy.countdown(store.remaining)).font(.system(size: 38, weight: .medium, design: .monospaced)).foregroundColor(accent)
                    if !s.task.isEmpty { Text(s.task).font(.headline).lineLimit(3) }
                    Text(store.status)
                    Text(store.systemStatus).font(.caption)
                    Button("End focus") { showEnd = true }.buttonStyle(.borderedProminent).tint(accent)
                    Button("Immediate exit") { store.end(outcome: "manual override") }
                    Text("App hiding stops immediately. Use Control Centre to end system Focus early.").font(.caption).foregroundColor(.secondary)
                } else {
                    Picker("Profile", selection: $profile) {
                        ForEach(FocusProfile.allCases) { p in Text(p.label).tag(p) }
                    }.onChange(of: profile) { p in minutes = String(p.defaultMinutes) }
                    HStack {
                        ForEach(FocusPolicy.presets, id: \.self) { m in
                            Button("\(m)m") { minutes = String(m) }.tint(minutes == String(m) ? accent : .secondary)
                        }
                    }
                    TextField("Minutes (5–240)", text: $minutes)
                    TextField("Task (optional)", text: $task)
                    Toggle("Hide selected distracting apps", isOn: $hideApps)
                    Toggle("Request macOS Focus via Shortcut", isOn: $systemFocus)
                    if systemFocus {
                        Toggle("I set up and tested the timed JakeOS shortcut", isOn: $confirmedSetup)
                        Text("The Shortcut must set only JakeOS Work Focus until the supplied deadline. JakeOS cannot read the actual system Focus state. Keep emergency contacts allowed.").font(.caption)
                    }
                    Button("Start focus") {
                        store.start(profile: profile, minutes: Int(minutes) ?? 0, task: task, hideApps: hideApps, systemFocus: systemFocus)
                    }.buttonStyle(.borderedProminent).tint(accent)
                        .disabled(!FocusPolicy.validMinutes(Int(minutes) ?? 0) || (systemFocus && !confirmedSetup))
                    Text(store.status).font(.caption)
                    Text(store.systemStatus).font(.caption)
                }
                Divider()
                Text("Distraction controls").font(.headline)
                Text("Selected apps are hidden, not closed. Apple system apps and designated recovery/work apps are protected. Stronger app and website limits are configured in Screen Time.").font(.caption)
                ForEach(store.blockedApps.keys.sorted(), id: \.self) { id in
                    HStack {
                        Text(store.blockedApps[id] ?? id); Spacer()
                        Button("Remove") { store.removeApp(id) }.disabled(store.session != nil)
                    }
                }
                Button("Add applications…") { store.chooseApp() }.disabled(store.session != nil)
                Button("Open System Settings") {
                    if let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.systempreferences") {
                        NSWorkspace.shared.open(url)
                    }
                }
                Divider()
                HStack {
                    Text("Recent sessions").font(.headline); Spacer()
                    Button("Clear") { showClear = true }.disabled(store.session != nil || store.history.isEmpty)
                }
                if store.history.isEmpty { Text("No sessions recorded.").font(.caption) }
                ForEach(store.history.prefix(10)) { r in
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\(r.profile.label) · \(r.minutes) min · \(r.outcome)")
                        Text(r.startedAt, style: .date).font(.caption).foregroundColor(.secondary)
                    }
                }
                Divider()
                Button("Quit JakeOS Focus") { NSApp.terminate(nil) }
            }.padding(16)
        }.frame(width: 390, height: 610)
            .alert("End Work Focus?", isPresented: $showEnd) {
                Button("End") { store.end() }; Button("Continue", role: .cancel) {}
            } message: { Text("App hiding will stop. For early release of native Focus, use Control Centre.") }
            .alert("Clear local session history?", isPresented: $showClear) {
                Button("Clear", role: .destructive) { store.clearHistory() }; Button("Cancel", role: .cancel) {}
            }
    }
}
