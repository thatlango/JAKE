import Foundation

// Runs a fixed, user-created Shortcut, with an absolute deadline as a temporary input file.
// No shell, private Focus APIs, arbitrary command execution or global DND changes.
final class ShortcutRunner {
    private var process: Process?
    private var timeout: DispatchWorkItem?
    var isRunning: Bool { process != nil }

    func start(until: Date, completion: @escaping (String) -> Void) {
        guard process == nil else { completion("A shortcut is already running."); return }
        let executable = URL(fileURLWithPath: "/usr/bin/shortcuts")
        guard FileManager.default.isExecutableFile(atPath: executable.path) else {
            completion("Shortcuts unavailable. Set Focus manually."); return
        }
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("jake-focus-" + UUID().uuidString, isDirectory: true)
        let input = folder.appendingPathComponent("deadline.txt")
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
            try ISO8601DateFormatter().string(from: until).write(to: input, atomically: true, encoding: .utf8)
        } catch {
            try? FileManager.default.removeItem(at: folder)
            completion("Unable to prepare Focus deadline."); return
        }
        let p = Process(); p.executableURL = executable
        p.arguments = ["run", "JakeOS Start Work Focus", "--input-path", input.path]
        p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
        process = p
        p.terminationHandler = { [weak self] finished in
            try? FileManager.default.removeItem(at: folder)
            DispatchQueue.main.async {
                guard let self = self, self.process === finished else { return }
                self.timeout?.cancel(); self.timeout = nil; self.process = nil
                completion(finished.terminationStatus == 0
                    ? "Shortcut completed. Confirm Focus in Control Centre."
                    : "Shortcut failed or cancelled. Use Control Centre.")
            }
        }
        do {
            try p.run()
            let work = DispatchWorkItem { [weak self, weak p] in
                guard let self = self, let p = p, self.process === p, p.isRunning else { return }
                p.terminate()
            }
            timeout = work; DispatchQueue.main.asyncAfter(deadline: .now() + 30, execute: work)
        } catch {
            process = nil; try? FileManager.default.removeItem(at: folder)
            completion("Could not run Focus shortcut. Use Control Centre.")
        }
    }
    func cancel() {
        timeout?.cancel()
        if let p = process, p.isRunning { p.terminate() }
    }
}
