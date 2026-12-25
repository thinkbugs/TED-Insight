import AppKit

// 生成 1024×1024 应用图标：macOS 圆角底板 + TED 红渐变 + 白色标题
let size = 1024
guard let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
    colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0
) else { exit(1) }

NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
let ctx = NSGraphicsContext.current!.cgContext
ctx.clear(CGRect(x: 0, y: 0, width: size, height: size))
ctx.setAllowsAntialiasing(true)
ctx.setShouldAntialias(true)

// 圆角底板（四边留白，符合 macOS Big Sur+ 图标比例）
let plate = NSBezierPath(roundedRect: CGRect(x: 64, y: 64, width: 896, height: 896), xRadius: 196, yRadius: 196)
let gradient = NSGradient(colors: [
    NSColor(calibratedRed: 1.00, green: 0.30, blue: 0.19, alpha: 1),
    NSColor(calibratedRed: 0.86, green: 0.12, blue: 0.07, alpha: 1),
    NSColor(calibratedRed: 0.55, green: 0.04, blue: 0.03, alpha: 1),
])!
gradient.draw(in: plate, angle: -62)

// 顶部柔光
let glow = NSBezierPath(ovalIn: CGRect(x: 150, y: 600, width: 740, height: 470))
NSGradient(colors: [
    NSColor(calibratedWhite: 1.0, alpha: 0.24),
    NSColor(calibratedWhite: 1.0, alpha: 0.0),
])!.draw(in: glow, relativeCenterPosition: NSPoint(x: 0, y: 0.25))

// 底部暗角
let shade = NSBezierPath(roundedRect: CGRect(x: 64, y: 64, width: 896, height: 896), xRadius: 196, yRadius: 196)
NSGradient(colors: [
    NSColor(calibratedWhite: 0.0, alpha: 0.30),
    NSColor(calibratedWhite: 0.0, alpha: 0.0),
])!.draw(in: shade, angle: 90)

// 中央播放三角徽标
let play = NSBezierPath()
play.move(to: NSPoint(x: 430, y: 760))
play.line(to: NSPoint(x: 430, y: 540))
play.line(to: NSPoint(x: 620, y: 650))
play.close()
NSColor.white.withAlphaComponent(0.96).setFill()
play.fill()

// 标题
let tedFont = NSFont.systemFont(ofSize: 250, weight: .heavy)
let tedAttrs: [NSAttributedString.Key: Any] = [
    .font: tedFont,
    .foregroundColor: NSColor.white,
    .kern: -4.0,
]
let ted = NSAttributedString(string: "TED", attributes: tedAttrs)
let tedSize = ted.size()
ted.draw(at: NSPoint(x: (CGFloat(size) - tedSize.width) / 2, y: 300))

let subFont = NSFont.systemFont(ofSize: 74, weight: .semibold)
let subAttrs: [NSAttributedString.Key: Any] = [
    .font: subFont,
    .foregroundColor: NSColor.white.withAlphaComponent(0.92),
    .kern: 16.0,
]
let sub = NSAttributedString(string: "INSIGHT", attributes: subAttrs)
let subSize = sub.size()
sub.draw(at: NSPoint(x: (CGFloat(size) - subSize.width) / 2 + 8, y: 170))

NSGraphicsContext.restoreGraphicsState()

guard let png = rep.representation(using: .png, properties: [:]) else { exit(1) }
let out = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "app-icon.png"
try! png.write(to: URL(fileURLWithPath: out))
print("icon written: \(out)")
