// A small Mac wrapper: starts the bundled server, opens the board in the default browser, stops the server on quit.
import AppKit

final class App: NSObject, NSApplicationDelegate {
  let args = Array(CommandLine.arguments.dropFirst())
  var server: Process?, pipe: Pipe?, link: URL?

  func applicationDidFinishLaunching(_ n: Notification) { menu(); start() }
  func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows: Bool) -> Bool { openBoard(); return false }
  func applicationWillTerminate(_ n: Notification) { if let s = server, s.isRunning { s.terminate() } }

  @objc func openBoard() {
    // If another copy was already serving the board, check again: it may have stopped since.
    if let l = link, server?.isRunning == true { show(l) } else { start() }
  }
  func show(_ l: URL) { if !args.contains("--no-open") { NSWorkspace.shared.open(l) } }

  func start() {
    if server?.isRunning == true { return }
    link = nil
    let box = Bundle.main.bundleURL.appendingPathComponent("Contents")
    let p = Process(), out = Pipe(), hold = Pipe()
    p.executableURL = box.appendingPathComponent("Helpers/node")
    p.arguments = [box.appendingPathComponent("Resources/app/server.js").path, "--app"] + args.filter { $0 != "--no-open" && !$0.hasPrefix("-psn") }
    p.standardOutput = out; p.standardInput = hold; p.standardError = FileHandle.nullDevice
    var text = "", found = false
    out.fileHandleForReading.readabilityHandler = { h in
      let d = h.availableData
      if d.isEmpty { h.readabilityHandler = nil; DispatchQueue.main.async { if !found { self.fail() } }; return }
      DispatchQueue.main.async {
        text += String(decoding: d, as: UTF8.self)
        guard !found, let line = text.split(separator: "\n").first(where: { $0.hasPrefix("PLOP_URL ") }), let l = URL(string: String(line.dropFirst(9))) else { return }
        found = true; self.link = l; self.show(l)
      }
    }
    server = p; pipe = hold
    do { try p.run() } catch { found = true; out.fileHandleForReading.readabilityHandler = nil; fail() }
  }

  func fail() {
    let a = NSAlert()
    a.messageText = "Plopboard could not start"
    a.informativeText = "Quit Plopboard and open it again. If that does not help, download a fresh copy. Your board is safe."
    NSApp.activate(ignoringOtherApps: true); a.runModal()
  }

  func menu() {
    let bar = NSMenu(), item = NSMenuItem(), m = NSMenu()
    m.addItem(withTitle: "Open Board", action: #selector(openBoard), keyEquivalent: "o").target = self
    m.addItem(.separator())
    m.addItem(withTitle: "Quit Plopboard", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    item.submenu = m; bar.addItem(item); NSApp.mainMenu = bar
  }
}

let app = NSApplication.shared, me = App()
app.setActivationPolicy(.regular)
app.delegate = me
app.run()
