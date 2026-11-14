// Development checks only: moves the mouse, or clicks, at x,y (global points). The mouse stays where it ends up.
//   click move <x> <y>     moves the mouse there
//   click click <x> <y>    moves there and clicks
// Built by the check that uses it (swiftc scripts/click.swift -o <dir>/click). The app that runs it needs
// Accessibility permission (System Settings → Privacy & Security → Accessibility).
import CoreGraphics
import Foundation

let args = CommandLine.arguments
guard args.count == 4, ["move", "click"].contains(args[1]), let x = Double(args[2]), let y = Double(args[3]) else {
  print("usage: click move|click <x> <y>")
  exit(2)
}
let source = CGEventSource(stateID: .hidSystemState)
let at = CGPoint(x: x, y: y)

func post(_ type: CGEventType) {
  CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: at, mouseButton: .left)?.post(tap: .cghidEventTap)
}

post(.mouseMoved)
if args[1] == "click" {
  usleep(40_000)
  post(.leftMouseDown)
  usleep(60_000)
  post(.leftMouseUp)
}
print("\(args[1]) \(Int(x)),\(Int(y))")
