// Draws the menu bar icon into resources/: a small pointer arrow, the guide's own mark.
// Run: npm run icons   (or: swift scripts/make-tray-icons.swift <preview.png> for a big preview)
// "Template" icons are black-on-transparent; macOS recolours them for light and dark menu bars.
import AppKit

/** Drawn in an 18×18 point box (y goes up): a tilted arrowhead with a notch, like a cursor. */
func draw() {
    NSColor.black.setFill()
    let p = NSBezierPath()
    p.move(to: NSPoint(x: 3.5, y: 15.5))   // tip
    p.line(to: NSPoint(x: 14.5, y: 10.0))
    p.line(to: NSPoint(x: 9.4, y: 8.6))
    p.line(to: NSPoint(x: 7.6, y: 3.0))
    p.close()
    p.lineJoinStyle = .round
    p.fill()
}

func render(size: CGFloat, scale: CGFloat, to path: String) {
    let px = Int(size * scale)
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8,
                               samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                               colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    rep.size = NSSize(width: size, height: size)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    NSGraphicsContext.current!.cgContext.scaleBy(x: size / 18, y: size / 18)
    draw()
    NSGraphicsContext.restoreGraphicsState()
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}

if CommandLine.arguments.count > 1 {
    render(size: 180, scale: 1, to: CommandLine.arguments[1])
} else {
    render(size: 18, scale: 1, to: "resources/trayTemplate.png")
    render(size: 18, scale: 2, to: "resources/trayTemplate@2x.png")
    print("icons written to resources/")
}
