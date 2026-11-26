// Draws the app icon: three joined nodes (a tiny neural network) on a flat purple rounded square, in every size macOS wants.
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
    NSColor(red: 124 / 255, green: 58 / 255, blue: 237 / 255, alpha: 1).setFill()
    shape.fill()
    NSGraphicsContext.current!.restoreGraphicsState()
    // Three nodes joined in a triangle: the smallest neural network. Flat colours, no gradient.
    // Points are on the 1024 grid, y up (the picture is the same both ways up).
    func p(_ x: CGFloat, _ y: CGFloat) -> NSPoint { NSPoint(x: x * s, y: y * s) }
    let top = p(340, 664), bottom = p(340, 360), out = p(680, 512)
    let links = NSBezierPath()
    links.move(to: top); links.line(to: out)
    links.move(to: bottom); links.line(to: out)
    links.move(to: top); links.line(to: bottom)
    links.lineWidth = 56 * s
    links.lineCapStyle = .round
    NSColor.white.setStroke()
    links.stroke()
    func dot(_ c: NSPoint, _ r: CGFloat, _ colour: NSColor) {
        colour.setFill()
        NSBezierPath(ovalIn: NSRect(x: c.x - r * s, y: c.y - r * s, width: 2 * r * s, height: 2 * r * s)).fill()
    }
    dot(top, 105, .white)
    dot(bottom, 105, .white)
    dot(out, 135, NSColor(red: 253 / 255, green: 224 / 255, blue: 71 / 255, alpha: 1))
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
