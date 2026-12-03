// ax-helper: reads the macOS accessibility tree (the AX API) so the guide can point at real buttons.
// Node talks to it over stdin/stdout, one JSON object per line: {"id": 1, "cmd": "find", ...} → {"id": 1, "ok": true, ...}.
// Coordinates are global points with the origin at the top-left of the main display — the same space Electron's
// `screen` module uses, so a frame from here can be drawn on the overlay without conversion.
// Build: npm run build:helper
import AppKit
import ApplicationServices

setvbuf(stdout, nil, _IOLBF, 0)

/// Replies and click events come from two threads: one line at a time.
let sendLock = NSLock()

func send(_ obj: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: obj),
          let line = String(data: data, encoding: .utf8) else {
        sendLock.lock(); print(#"{"ok":false,"error":"could not encode reply"}"#); sendLock.unlock()
        return
    }
    sendLock.lock(); print(line); sendLock.unlock()
}

struct HelperError: Error, CustomStringConvertible {
    let description: String
    init(_ d: String) { description = d }
}

// MARK: - Reading attributes

/// Attributes read in one round trip per element (AXUIElementCopyMultipleAttributeValues).
let BASIC_ATTRS = ["AXRole", "AXSubrole", "AXTitle", "AXDescription", "AXHelp", "AXIdentifier",
                   "AXPosition", "AXSize", "AXChildren", "AXEnabled"] as [CFString]
/// Roles whose value is short and names the element (a label, a field). A text area's value is its whole
/// contents (a terminal's scrollback), so it's never read.
let VALUE_ROLES: Set<String> = ["AXStaticText", "AXTextField", "AXComboBox", "AXCheckBox", "AXRadioButton", "AXPopUpButton", "AXMenuButton"]
/// Roles that can have a placeholder (the grey words in an empty box), read as one more name.
let PLACEHOLDER_ROLES: Set<String> = ["AXTextField", "AXComboBox"]

struct Node {
    let el: AXUIElement
    var role = "", subrole = "", title = "", desc = "", help = "", ident = "", value = "", placeholder = ""
    var frame: CGRect? = nil
    var enabled = true
    var children: [AXUIElement] = []
}

func str(_ v: AnyObject?) -> String {
    guard let v else { return "" }
    if CFGetTypeID(v) == CFStringGetTypeID() { return v as! String }
    return ""
}

func read(_ el: AXUIElement) -> Node {
    var n = Node(el: el)
    var raw: CFArray?
    guard AXUIElementCopyMultipleAttributeValues(el, BASIC_ATTRS as CFArray, AXCopyMultipleAttributeOptions(rawValue: 0), &raw) == .success,
          let vals = raw as? [AnyObject], vals.count == BASIC_ATTRS.count else { return n }
    // Missing attributes come back as an AXValue holding an error, which `str` ignores.
    n.role = str(vals[0]); n.subrole = str(vals[1]); n.title = str(vals[2]); n.desc = str(vals[3])
    n.help = str(vals[4]); n.ident = str(vals[5])
    var p = CGPoint.zero, s = CGSize.zero
    if CFGetTypeID(vals[6]) == AXValueGetTypeID(), CFGetTypeID(vals[7]) == AXValueGetTypeID(),
       AXValueGetValue(vals[6] as! AXValue, .cgPoint, &p), AXValueGetValue(vals[7] as! AXValue, .cgSize, &s) {
        n.frame = CGRect(origin: p, size: s)
    }
    if let kids = vals[8] as? [AXUIElement] { n.children = kids }
    if CFGetTypeID(vals[9]) == CFBooleanGetTypeID() { n.enabled = (vals[9] as! Bool) }
    if VALUE_ROLES.contains(n.role) {
        var v: AnyObject?
        if AXUIElementCopyAttributeValue(el, "AXValue" as CFString, &v) == .success { n.value = String(str(v).prefix(200)) }
    }
    // A search box on a web page often has no label, only grey words inside it ("Search datasets…"): Chrome gives
    // those as the placeholder, not as the title or description.
    if PLACEHOLDER_ROLES.contains(n.role) {
        var v: AnyObject?
        if AXUIElementCopyAttributeValue(el, "AXPlaceholderValue" as CFString, &v) == .success { n.placeholder = String(str(v).prefix(200)) }
    }
    return n
}

/// The text cursor's rectangle on screen (top-left origin), from the element's selection. nil if it has none.
func caretRect(_ el: AXUIElement) -> CGRect? {
    var sel: AnyObject?
    guard AXUIElementCopyAttributeValue(el, "AXSelectedTextRange" as CFString, &sel) == .success, let sel else { return nil }
    var range = CFRange()
    guard AXValueGetValue(sel as! AXValue, .cfRange, &range) else { return nil }
    // An empty selection has no bounds in some apps: measure the character before it (or after, at the very start).
    var probe = CFRange(location: max(0, range.location - (range.length == 0 ? 1 : 0)), length: max(1, range.length))
    guard let arg = AXValueCreate(.cfRange, &probe) else { return nil }
    var out: AnyObject?
    guard AXUIElementCopyParameterizedAttributeValue(el, "AXBoundsForRange" as CFString, arg, &out) == .success, let out else { return nil }
    var r = CGRect.zero
    guard AXValueGetValue(out as! AXValue, .cgRect, &r), r.height > 0 else { return nil }
    // Just after that character, where the next one will be typed.
    return range.length == 0 && range.location > 0 ? CGRect(x: r.maxX, y: r.minY, width: 2, height: r.height) : r
}

func frameJSON(_ r: CGRect?) -> Any {
    guard let r else { return NSNull() }
    return ["x": Double(r.minX), "y": Double(r.minY), "w": Double(r.width), "h": Double(r.height)]
}

func describe(_ n: Node) -> [String: Any] {
    var d: [String: Any] = ["role": n.role, "frame": frameJSON(n.frame)]
    if !n.subrole.isEmpty { d["subrole"] = n.subrole }
    if !n.title.isEmpty { d["title"] = n.title }
    if !n.desc.isEmpty { d["description"] = n.desc }
    if !n.help.isEmpty { d["help"] = String(n.help.prefix(120)) }
    if !n.ident.isEmpty { d["identifier"] = n.ident }
    if !n.value.isEmpty { d["value"] = n.value }
    if !n.placeholder.isEmpty { d["placeholder"] = n.placeholder }
    if !n.enabled { d["enabled"] = false }
    return d
}

/// Union of all screens, for "is this on screen at all".
func screensUnion() -> CGRect {
    // NSScreen frames have a bottom-left origin; AX uses top-left of the main display. Flip each.
    let mainH = NSScreen.screens.first?.frame.height ?? 0
    return NSScreen.screens.reduce(CGRect.null) { acc, s in
        let f = s.frame
        return acc.union(CGRect(x: f.minX, y: mainH - f.maxY, width: f.width, height: f.height))
    }
}

// MARK: - Apps

func runningApp(_ req: [String: Any]) throws -> NSRunningApplication {
    if let bid = req["bundleId"] as? String,
       let app = NSRunningApplication.runningApplications(withBundleIdentifier: bid).first { return app }
    if let name = req["app"] as? String,
       let app = NSWorkspace.shared.runningApplications.first(where: { $0.localizedName?.lowercased() == name.lowercased() }) { return app }
    if let pid = req["pid"] as? Int, let app = NSRunningApplication(processIdentifier: pid_t(pid)) { return app }
    throw HelperError("app not running")
}

/// Chromium and Electron apps (Chrome, VS Code) only build their accessibility tree once an assistive app asks.
var enabledPids = Set<pid_t>()
func appElement(_ app: NSRunningApplication) -> AXUIElement {
    let el = AXUIElementCreateApplication(app.processIdentifier)
    AXUIElementSetMessagingTimeout(el, 1.0)
    if !enabledPids.contains(app.processIdentifier) {
        enabledPids.insert(app.processIdentifier)
        let manual = AXUIElementSetAttributeValue(el, "AXManualAccessibility" as CFString, kCFBooleanTrue)
        if manual != .success {
            _ = AXUIElementSetAttributeValue(el, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
        }
        // The tree is built asynchronously the first time; give it a moment.
        usleep(manual == .success ? 250_000 : 400_000)
    }
    return el
}

// MARK: - Finding elements

/// Elements returned by `find`, so `elementAt` can compare against the exact element later and `frame` can read
/// where it is now. The newest KEPT_REFS are kept: the guide follows one element while it looks up others.
var lastFound: [Int: AXUIElement] = [:]
var nextRef = 1
let KEPT_REFS = 256

struct Query {
    var role: String?
    var subrole: String?
    var text: String?
    var match = "contains" // exact | prefix | contains
    var inMenuBar = false
    var fromApp = false // search from the app itself, not its windows (the Dock's icons hang off the app)
    var inExtras = false // the menu bar's status icons (Spotlight, Wi-Fi, …), owned by system apps
    var caret = false // a text area: return where the text cursor is (where you type), not the whole area
    var thin = false // keep elements 0 points wide too (VS Code's text box at the cursor of an editor without focus)

    init(_ q: [String: Any]) {
        role = q["role"] as? String
        subrole = q["subrole"] as? String
        text = (q["text"] as? String)?.lowercased()
        match = q["match"] as? String ?? "contains"
        inMenuBar = q["menuBar"] as? Bool ?? false
        fromApp = q["fromApp"] as? Bool ?? false
        inExtras = q["extras"] as? Bool ?? false
        caret = q["caret"] as? Bool ?? false
        thin = q["thin"] as? Bool ?? false
    }

    /// 0 = no match; higher = better (exact beats prefix beats contains).
    func score(_ n: Node) -> Int {
        if let role, role != n.role { return 0 }
        if let subrole, subrole != n.subrole { return 0 }
        guard let text else { return 1 }
        var best = 0
        for raw in [n.title, n.desc, n.value, n.placeholder, n.ident, n.help] where !raw.isEmpty {
            let s = raw.lowercased()
            // VS Code adds the shortcut to labels: "Explorer (⇧⌘E)". Compare without it too.
            let bare = s.replacingOccurrences(of: #"\s*\([^)]*\)\s*$"#, with: "", options: .regularExpression)
            if s == text || bare == text { best = max(best, 3) }
            else if match != "exact" && (s.hasPrefix(text) || bare.hasPrefix(text)) { best = max(best, 2) }
            else if match == "contains" && s.contains(text) { best = max(best, 1) }
        }
        return best
    }
}

/// Things a person can click or type into. On a tie they beat labels and groups with the same text
/// (VS Code's "Explorer" button vs. the "Explorer" heading of the side bar).
let ACTIONABLE: Set<String> = ["AXButton", "AXRadioButton", "AXCheckBox", "AXPopUpButton", "AXMenuButton", "AXMenuBarItem",
                               "AXMenuItem", "AXTextField", "AXTextArea", "AXComboBox", "AXLink", "AXTab"]

/// Which window is "the app's window": a normal one first, a dialog or panel next. Last, the windows without a kind:
/// a full-screen app has one for the strip along the top of the screen, listed before its real window.
/// Anything that isn't a window: 0.
func windowRank(_ n: Node) -> Int {
    if n.role != "AXWindow" { return 0 }
    return n.subrole == "AXStandardWindow" ? 0 : (n.subrole == "AXUnknown" || n.subrole.isEmpty ? 2 : 1)
}

func find(_ req: [String: Any]) throws -> [String: Any] {
    let start = Date()
    let app = try runningApp(req)
    let root = appElement(app)
    let q = Query(req["query"] as? [String: Any] ?? [:])
    let maxNodes = req["maxNodes"] as? Int ?? 8000
    let maxDepth = req["maxDepth"] as? Int ?? 60
    let limit = req["limit"] as? Int ?? 5
    let screens = screensUnion()

    // Start from the windows, front to back (or the menu bar), breadth first.
    var roots: [AXUIElement] = []
    if q.fromApp {
        roots = [root]
    } else if q.inExtras {
        var mb: AnyObject?
        if AXUIElementCopyAttributeValue(root, "AXExtrasMenuBar" as CFString, &mb) == .success { roots = [mb as! AXUIElement] }
    } else if q.inMenuBar {
        var mb: AnyObject?
        if AXUIElementCopyAttributeValue(root, "AXMenuBar" as CFString, &mb) == .success { roots = [mb as! AXUIElement] }
    } else {
        // A hidden app (⌘H) keeps its windows' frames, but you can't see them: say so, so the guide asks to switch.
        if app.isHidden { throw HelperError("app is hidden") }
        var wins: AnyObject?
        if AXUIElementCopyAttributeValue(root, "AXWindows" as CFString, &wins) == .success, let w = wins as? [AXUIElement] {
            // A minimized window (in the Dock) keeps its old frame too: never look inside it.
            roots = w.filter { !isMinimized($0) }
            if roots.isEmpty && !w.isEmpty { throw HelperError("all windows minimized") }
        }
    }
    if roots.isEmpty { throw HelperError(q.inMenuBar ? "no menu bar" : "no windows (is the app open, and is Accessibility allowed?)") }

    // element, depth, window index, inside a web page (under an AXWebArea)
    var queue: [(AXUIElement, Int, Int, Bool)] = roots.enumerated().map { ($0.element, 0, $0.offset, false) }
    var head = 0
    var visited = 0
    var hits: [(score: Int, window: Int, area: Double, web: Bool, node: Node)] = []
    while head < queue.count && visited < maxNodes {
        let (el, depth, win, web) = queue[head]; head += 1
        visited += 1
        let n = read(el)
        let s = q.score(n)
        if s > 0, let f = n.frame, f.width >= (q.thin ? 0 : 1), f.height >= 1, screens.intersects(f.insetBy(dx: q.thin ? -1 : 0, dy: 0)) {
            hits.append((s, win, Double(f.width * f.height), web, n))
        }
        let inWeb = web || n.role == "AXWebArea"
        if depth < maxDepth { for c in n.children where !(depth == 0 && q.fromApp && isMinimized(c)) { queue.append((c, depth + 1, win, inWeb)) } }
    }
    // Best text match first, then the app's own controls before a web page's (a page's "Reload" button must not win
    // over the toolbar's), then a real window, then something clickable, then the frontmost window, then the
    // smallest element.
    hits.sort { a, b in
        if a.score != b.score { return a.score > b.score }
        if a.web != b.web { return !a.web }
        let wa = windowRank(a.node), wb = windowRank(b.node)
        if wa != wb { return wa < wb }
        let ca = ACTIONABLE.contains(a.node.role), cb = ACTIONABLE.contains(b.node.role)
        if ca != cb { return ca }
        return a.window != b.window ? a.window < b.window : a.area < b.area
    }
    lastFound = lastFound.filter { $0.key > nextRef - KEPT_REFS }
    var out: [[String: Any]] = []
    for h in hits.prefix(limit) {
        let ref = nextRef; nextRef += 1
        lastFound[ref] = h.node.el
        var d = describe(h.node)
        if q.caret, let c = caretRect(h.node.el), screens.intersects(c) {
            d["box"] = d["frame"] // the element's own frame (`frame` below asks about this one)
            d["frame"] = frameJSON(c)
            d["caret"] = true
        }
        d["ref"] = ref
        d["window"] = h.window
        out.append(d)
    }
    return ["ok": true, "elements": out, "visited": visited, "truncated": head < queue.count,
            "ms": Int(Date().timeIntervalSince(start) * 1000)]
}

// MARK: - Following an element

/// Where an element from an earlier `find` is now: two attribute reads, no walk through the tree. An error when it's
/// gone (its window closed, or the app made a new element for it).
func frameOf(_ req: [String: Any]) throws -> [String: Any] {
    guard let ref = req["ref"] as? Int, let el = lastFound[ref] else { throw HelperError("unknown ref") }
    var pv: AnyObject?, sv: AnyObject?
    var p = CGPoint.zero, s = CGSize.zero
    guard AXUIElementCopyAttributeValue(el, "AXPosition" as CFString, &pv) == .success,
          AXUIElementCopyAttributeValue(el, "AXSize" as CFString, &sv) == .success,
          let pv, let sv, CFGetTypeID(pv) == AXValueGetTypeID(), CFGetTypeID(sv) == AXValueGetTypeID(),
          AXValueGetValue(pv as! AXValue, .cgPoint, &p), AXValueGetValue(sv as! AXValue, .cgSize, &s) else {
        throw HelperError("element gone")
    }
    return ["ok": true, "frame": frameJSON(CGRect(origin: p, size: s))]
}

// MARK: - Hit testing

func isMinimized(_ el: AXUIElement) -> Bool {
    var v: AnyObject?
    guard AXUIElementCopyAttributeValue(el, "AXMinimized" as CFString, &v) == .success, let b = v as? Bool else { return false }
    return b
}

/// The window an element is in (nil for the menu bar, the Dock, and apps that don't say).
func windowOf(_ el: AXUIElement) -> AXUIElement? {
    var w: AnyObject?
    guard AXUIElementCopyAttributeValue(el, "AXWindow" as CFString, &w) == .success, let w,
          CFGetTypeID(w) == AXUIElementGetTypeID() else { return nil }
    return (w as! AXUIElement)
}

func parent(_ el: AXUIElement) -> AXUIElement? {
    var p: AnyObject?
    guard AXUIElementCopyAttributeValue(el, "AXParent" as CFString, &p) == .success, let p else { return nil }
    return (p as! AXUIElement)
}

/// What's really at (x, y)? Optionally compared with an element from the last `find`:
/// same = the element itself, inside = one of its descendants (e.g. the icon inside a button).
func elementAt(_ req: [String: Any]) throws -> [String: Any] {
    let x = Float(req["x"] as? Double ?? 0), y = Float(req["y"] as? Double ?? 0)
    let system = AXUIElementCreateSystemWide()
    AXUIElementSetMessagingTimeout(system, 1.0)
    var hitRef: AXUIElement?
    let err = AXUIElementCopyElementAtPosition(system, x, y, &hitRef)
    guard err == .success, let hit = hitRef else { throw HelperError("nothing at that point (\(err.rawValue))") }
    var pid: pid_t = 0
    AXUIElementGetPid(hit, &pid)
    let owner = NSRunningApplication(processIdentifier: pid)
    var out: [String: Any] = ["ok": true, "hit": describe(read(hit)), "pid": Int(pid),
                              "app": owner?.localizedName ?? "", "bundleId": owner?.bundleIdentifier ?? ""]
    if let ref = req["ref"] as? Int, let target = lastFound[ref] {
        var same = CFEqual(hit, target)
        var inside = false
        var el = hit
        var steps = 0
        while !same && !inside && steps < 30, let p = parent(el) {
            if CFEqual(p, target) { inside = true }
            el = p; steps += 1
        }
        // Some apps hand back a fresh element object for the same thing: fall back to identical role + frame.
        if !same && !inside {
            let a = read(hit), b = read(target)
            if a.role == b.role && a.frame == b.frame { same = true }
        }
        out["same"] = same
        out["inside"] = inside
        // Another window of the same app on top of the target (two Terminal windows): same app, other window.
        if !same && !inside, let hw = windowOf(hit), let tw = windowOf(target) {
            var sameWindow = CFEqual(hw, tw)
            if !sameWindow { let a = read(hw), b = read(tw); sameWindow = a.frame == b.frame && a.title == b.title }
            out["sameWindow"] = sameWindow
        }
    }
    return out
}

// MARK: - What has focus (for "ask about what's on screen")

/// The focused app, its window title, and the focused element's text: the last `maxChars` of its value (a
/// terminal's text area holds the whole scrollback; the end is what's on screen) and any selected text.
func focused(_ req: [String: Any]) throws -> [String: Any] {
    let maxChars = req["maxChars"] as? Int ?? 4000
    guard let app = NSWorkspace.shared.frontmostApplication else { throw HelperError("no frontmost app") }
    var out: [String: Any] = ["ok": true, "app": app.localizedName ?? "", "bundleId": app.bundleIdentifier ?? ""]
    if req["textFrom"] as? [String] != nil, !(req["textFrom"] as! [String]).contains(app.bundleIdentifier ?? "") {
        return out // not an app the guide may read text from: name only
    }
    let appEl = appElement(app)
    var win: AnyObject?
    if AXUIElementCopyAttributeValue(appEl, "AXFocusedWindow" as CFString, &win) == .success, let w = win {
        var title: AnyObject?
        if AXUIElementCopyAttributeValue(w as! AXUIElement, "AXTitle" as CFString, &title) == .success { out["window"] = str(title) }
    }
    var el: AnyObject?
    guard AXUIElementCopyAttributeValue(appEl, "AXFocusedUIElement" as CFString, &el) == .success, let e = el else { return out }
    let element = e as! AXUIElement
    let n = read(element)
    out["role"] = n.role
    if !n.title.isEmpty || !n.desc.isEmpty { out["label"] = n.title.isEmpty ? n.desc : n.title }
    var value: AnyObject?
    if AXUIElementCopyAttributeValue(element, "AXValue" as CFString, &value) == .success {
        let text = str(value)
        if !text.isEmpty { out["text"] = String(text.suffix(maxChars)) }
    }
    var selected: AnyObject?
    if AXUIElementCopyAttributeValue(element, "AXSelectedText" as CFString, &selected) == .success {
        let text = str(selected)
        if !text.isEmpty { out["selected"] = String(text.prefix(maxChars)) }
    }
    return out
}

// MARK: - Debugging: print part of the tree

func dump(_ req: [String: Any]) throws -> [String: Any] {
    let app = try runningApp(req)
    let root = appElement(app)
    let maxDepth = req["maxDepth"] as? Int ?? 8
    let maxNodes = req["maxNodes"] as? Int ?? 400
    var lines: [String] = []
    var count = 0
    func walk(_ el: AXUIElement, _ depth: Int) {
        guard count < maxNodes else { return }
        count += 1
        let n = read(el)
        let f = n.frame.map { "\(Int($0.minX)),\(Int($0.minY)) \(Int($0.width))×\(Int($0.height))" } ?? "-"
        let label = [n.title, n.desc, n.value, n.ident].filter { !$0.isEmpty }.map { "\"\(String($0.prefix(50)))\"" }.joined(separator: " ")
        lines.append(String(repeating: "  ", count: depth) + "\(n.role)\(n.subrole.isEmpty ? "" : "/" + n.subrole) \(label) [\(f)]")
        if depth < maxDepth { for c in n.children { walk(c, depth + 1) } }
    }
    var wins: AnyObject?
    if req["fromApp"] as? Bool == true {
        walk(root, 0)
    } else if req["extras"] as? Bool == true {
        var mb: AnyObject?
        if AXUIElementCopyAttributeValue(root, "AXExtrasMenuBar" as CFString, &mb) == .success { walk(mb as! AXUIElement, 0) }
    } else if req["menuBar"] as? Bool == true {
        var mb: AnyObject?
        if AXUIElementCopyAttributeValue(root, "AXMenuBar" as CFString, &mb) == .success { walk(mb as! AXUIElement, 0) }
    } else if AXUIElementCopyAttributeValue(root, "AXWindows" as CFString, &wins) == .success, let w = wins as? [AXUIElement] {
        for win in w { walk(win, 0) }
    }
    return ["ok": true, "tree": lines.joined(separator: "\n"), "nodes": count]
}

// MARK: - Commands

// ---------- clicks ----------
// Where each left click lands, so the guide can move its arrow on after the learner clicked the spot it points at.
// A listen-only event tap on its own thread: it gets mouse presses only (no keys), and never changes or holds up a
// click. macOS asks for no permission for it. Each press is sent as {"event": "click", "x": …, "y": …}, in the same
// global points as every frame here.
var clickTap: CFMachPort?
var clicksOn = false

func watchClicks(_ on: Bool) -> [String: Any] {
    clicksOn = on
    if let tap = clickTap {
        CGEvent.tapEnable(tap: tap, enable: on)
        return ["ok": true, "watching": on]
    }
    if !on { return ["ok": true, "watching": false] }
    let ready = DispatchSemaphore(value: 0)
    Thread {
        let mask = CGEventMask(1 << CGEventType.leftMouseDown.rawValue)
        clickTap = CGEvent.tapCreate(tap: .cgSessionEventTap, place: .tailAppendEventTap, options: .listenOnly, eventsOfInterest: mask,
                                     callback: { _, type, event, _ in
            if type == .leftMouseDown {
                let p = event.location
                send(["event": "click", "x": Double(p.x), "y": Double(p.y)])
            } else if (type == .tapDisabledByTimeout || type == .tapDisabledByUserInput), clicksOn, let tap = clickTap {
                CGEvent.tapEnable(tap: tap, enable: true) // macOS turned it off (it was slow): on again
            }
            return Unmanaged.passUnretained(event)
        }, userInfo: nil)
        guard let tap = clickTap else { ready.signal(); return }
        CFRunLoopAddSource(CFRunLoopGetCurrent(), CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0), .commonModes)
        CGEvent.tapEnable(tap: tap, enable: true)
        ready.signal()
        CFRunLoopRun()
    }.start()
    ready.wait()
    return clickTap != nil ? ["ok": true, "watching": true] : ["ok": false, "error": "could not watch clicks"]
}

func handle(_ req: [String: Any]) -> [String: Any] {
    let cmd = req["cmd"] as? String ?? ""
    do {
        switch cmd {
        case "permission":
            return ["ok": true, "granted": AXIsProcessTrusted()]
        case "requestPermission":
            // Shows the system prompt and adds this program's responsible app to the Accessibility list.
            let opts = ["AXTrustedCheckOptionPrompt": true] as CFDictionary
            return ["ok": true, "granted": AXIsProcessTrustedWithOptions(opts)]
        case "apps":
            let apps = NSWorkspace.shared.runningApplications.filter { $0.activationPolicy == .regular }.map {
                ["name": $0.localizedName ?? "", "bundleId": $0.bundleIdentifier ?? "", "pid": Int($0.processIdentifier), "active": $0.isActive] as [String: Any]
            }
            return ["ok": true, "apps": apps]
        case "frontmost":
            guard let a = NSWorkspace.shared.frontmostApplication else { throw HelperError("no frontmost app") }
            return ["ok": true, "name": a.localizedName ?? "", "bundleId": a.bundleIdentifier ?? "", "pid": Int(a.processIdentifier)]
        case "activate":
            let app = try runningApp(req)
            return ["ok": true, "activated": app.activate(options: [])]
        case "find":
            guard AXIsProcessTrusted() else { throw HelperError("no permission") }
            return try find(req)
        case "elementAt":
            guard AXIsProcessTrusted() else { throw HelperError("no permission") }
            return try elementAt(req)
        case "frame":
            guard AXIsProcessTrusted() else { throw HelperError("no permission") }
            return try frameOf(req)
        case "dump":
            guard AXIsProcessTrusted() else { throw HelperError("no permission") }
            return try dump(req)
        case "focused":
            guard AXIsProcessTrusted() else { throw HelperError("no permission") }
            return try focused(req)
        case "watchClicks":
            return watchClicks(req["on"] as? Bool ?? true)
        default:
            return ["ok": false, "error": "unknown command: \(cmd)"]
        }
    } catch {
        return ["ok": false, "error": "\(error)"]
    }
}

while let line = readLine() {
    guard let data = line.data(using: .utf8),
          let req = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
        send(["ok": false, "error": "bad JSON"])
        continue
    }
    var res = handle(req)
    res["id"] = req["id"] ?? NSNull()
    send(res)
}
