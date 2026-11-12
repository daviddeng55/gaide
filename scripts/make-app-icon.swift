// Draws the app icon: the guide's arrow, white on a blue rounded square, in every size macOS wants.
// Run: swift scripts/make-app-icon.swift <out.iconset>   then: iconutil -c icns <out.iconset> -o resources/icon.icns
import AppKit

func draw(size: CGFloat) -> NSBitmapImageRep {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size), pixelsHigh: Int(size), bitsPerSample: 8,
                               samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let s = size / 1024
    // macOS icon grid: an 824-point rounded square centred in 1024, corner radius ~185.
    let box = NSRect(x: 100 * s, y: 100 * s, width: 824 * s, height: 824 * s)
    let shape = NSBezierPath(roundedRect: box, xRadius: 185 * s, yRadius: 185 * s)
    NSGraphicsContext.current!.saveGraphicsState()
    let shadow = NSShadow()
    shadow.shadowColor = NSColor.black.withAlphaComponent(0.25)
    shadow.shadowOffset = NSSize(width: 0, height: -10 * s)
    shadow.shadowBlurRadius = 24 * s
    shadow.set()
    NSColor(red: 0.18, green: 0.48, blue: 0.96, alpha: 1).setFill()
    shape.fill()
    NSGraphicsContext.current!.restoreGraphicsState()
    NSGradient(starting: NSColor(red: 0.33, green: 0.62, blue: 1.0, alpha: 1), ending: NSColor(red: 0.13, green: 0.38, blue: 0.90, alpha: 1))!
        .draw(in: shape, angle: -90)
    // The arrow (same shape as the menu bar icon and the on-screen pointer), tip up-left.
    let a = NSBezierPath()
    // Centred on the box: the arrow's own bounds run from (2, 2) to (20, 19.8), so its middle is (11, 10.9).
    func p(_ x: CGFloat, _ y: CGFloat) -> NSPoint { NSPoint(x: (512 + (x - 11) * 25) * s, y: (512 - (y - 10.9) * 25) * s) }
    a.move(to: p(2, 2))
    a.line(to: p(20, 9.2))
    a.line(to: p(12.2, 11.9))
    a.line(to: p(9.4, 19.8))
    a.close()
    a.lineJoinStyle = .round
    a.lineWidth = 22 * s
    NSColor.white.setFill()
    NSColor.white.setStroke()
    a.fill()
    a.stroke()
    NSGraphicsContext.restoreGraphicsState()
    return rep
}

let out = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "icon.iconset"
try? FileManager.default.createDirectory(atPath: out, withIntermediateDirectories: true)
for base in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let name = scale == 1 ? "icon_\(base)x\(base).png" : "icon_\(base)x\(base)@2x.png"
        try! draw(size: CGFloat(base * scale)).representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(out)/\(name)"))
    }
}
print("wrote \(out)")
