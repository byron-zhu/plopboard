// Draws the app icon: swift icon.swift <folder.iconset>
import AppKit
let dir = CommandLine.arguments[1]
func draw(_ px: Int, _ name: String) {
  let r = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: r)
  let s = CGFloat(px) / 100, c = NSGraphicsContext.current!.cgContext
  c.scaleBy(x: s, y: s)
  // Same drawing as media/plopboard-mark.svg: origin in the middle, y down.
  c.translateBy(x: 50, y: 50); c.scaleBy(x: 0.875, y: -0.875)
  c.setFillColor(NSColor(srgbRed: 0.957, green: 0.388, blue: 0.165, alpha: 1).cgColor); c.fillEllipse(in: CGRect(x: -48, y: -48, width: 96, height: 96))
  c.translateBy(x: 0, y: -3); c.scaleBy(x: 1.34, y: 1.34)
  func dot(_ x: Double, _ y: Double, _ rx: Double, _ ry: Double) { c.fillEllipse(in: CGRect(x: x - rx, y: y - ry, width: rx * 2, height: ry * 2)) }
  let ink = NSColor(srgbRed: 0.141, green: 0.102, blue: 0.09, alpha: 1).cgColor
  c.setFillColor(ink); for x in [-15.5, 15.5] { dot(x, 1, 5.8, 7.2) }
  c.setFillColor(NSColor.white.cgColor); for x in [-13.7, 17.3] { dot(x, -2, 2.2, 2.2) }
  c.setStrokeColor(ink); c.setLineWidth(2.9); c.setLineCap(.round)
  c.move(to: CGPoint(x: -6.5, y: 9.5)); c.addQuadCurve(to: CGPoint(x: 6.5, y: 9.5), control: CGPoint(x: 0, y: 16)); c.strokePath()
  c.setFillColor(NSColor(srgbRed: 1, green: 0.616, blue: 0.541, alpha: 1).cgColor); for x in [-26.5, 26.5] { dot(x, 11, 4.8, 3.2) }
  try! r.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: dir + "/" + name + ".png"))
}
for n in [16, 32, 128, 256, 512] { draw(n, "icon_\(n)x\(n)"); draw(n * 2, "icon_\(n)x\(n)@2x") }
