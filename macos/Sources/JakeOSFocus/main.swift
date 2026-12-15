import AppKit
import SwiftUI
import FocusCore
import Combine

// AppKit menu-bar host supports macOS 12 on both Intel and Apple Silicon.
final class AppDelegate: NSObject, NSApplicationDelegate, NSPopoverDelegate {
    private var item: NSStatusItem!
    private let popover = NSPopover()
    private let store = FocusStore()
    private var subscriptions = Set<AnyCancellable>()
    func applicationDidFinishLaunching(_ notification: Notification) {
        item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        item.button?.target = self; item.button?.action = #selector(toggle)
        item.button?.image = NSImage(systemSymbolName: "shield", accessibilityDescription: "JakeOS Work Focus")
        item.button?.title = " Focus"
        popover.contentSize = NSSize(width: 390, height: 610)
        popover.behavior = .transient; popover.delegate = self
        popover.contentViewController = NSHostingController(rootView: FocusView(store: store))
        store.$remaining.combineLatest(store.$session).receive(on: RunLoop.main).sink { [weak self] remaining, session in
            self?.item.button?.title = session == nil ? " Focus" : " " + FocusPolicy.countdown(remaining)
        }.store(in: &subscriptions)
    }
    @objc private func toggle() {
        guard let button = item.button else { return }
        if popover.isShown { popover.performClose(nil) }
        else {
            NSApp.activate(ignoringOtherApps: true)
            popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
        }
    }
    func applicationWillTerminate(_ notification: Notification) { store.end(outcome: "app quit") }
}
let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
