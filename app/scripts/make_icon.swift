#!/usr/bin/env swift
// Generate Screen Dive's macOS AppIcon.icns from the Screen Dive dive mark.
//
// The mark is a head dot above two nested downward chevrons in an aqua
// gradient on a midnight-navy squircle. scripts/brand/generate_assets.py
// draws the same geometry for the PNG, ICO and ICNS files committed in this
// repository; this script is the native macOS way to regenerate the ICNS.
//
// Usage: swift app/scripts/make_icon.swift [output.icns]
import AppKit
import CoreGraphics
import Foundation

let outPath = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "app/Resources/AppIcon.icns"

func color(_ hex: UInt32, alpha: CGFloat = 1.0) -> CGColor {
    CGColor(
        colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!,
        components: [
            CGFloat((hex >> 16) & 0xFF) / 255.0,
            CGFloat((hex >> 8) & 0xFF) / 255.0,
            CGFloat(hex & 0xFF) / 255.0,
            alpha,
        ]
    )!
}

func drawIcon(size px: Int) -> NSBitmapImageRep {
    let s = CGFloat(px)
    let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: px,
        pixelsHigh: px,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    )!
    rep.size = NSSize(width: s, height: s)

    NSGraphicsContext.saveGraphicsState()
    let ctx = NSGraphicsContext(bitmapImageRep: rep)!.cgContext
    let cs = CGColorSpace(name: CGColorSpace.sRGB)!

    // Flip to top-left origin so the mark coordinates match the design box.
    ctx.translateBy(x: 0, y: s)
    ctx.scaleBy(x: 1, y: -1)

    // Standard macOS Big Sur+ icon inset (~9.7% margin, rounded tile).
    let inset = s * (100.0 / 1024.0)
    let box = CGRect(x: inset, y: inset, width: s - 2 * inset, height: s - 2 * inset)
    let radius = box.width * 0.225
    let squircle = CGPath(roundedRect: box, cornerWidth: radius, cornerHeight: radius, transform: nil)

    // Subtle outer elevation shadow.
    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -s * 0.018), blur: s * 0.032, color: color(0x000000, alpha: 0.32))
    ctx.addPath(squircle)
    ctx.setFillColor(color(0x040A14))
    ctx.fillPath()
    ctx.restoreGState()

    // Clip to the tile for background + glow + rim.
    ctx.saveGState()
    ctx.addPath(squircle)
    ctx.clip()

    // Deep ocean navy gradient background.
    let bgGrad = CGGradient(
        colorsSpace: cs,
        colors: [color(0x1C3A5E), color(0x0C1E34), color(0x040A14)] as CFArray,
        locations: [0.0, 0.5, 1.0]
    )!
    ctx.drawLinearGradient(
        bgGrad,
        start: CGPoint(x: box.minX, y: box.minY),
        end: CGPoint(x: box.maxX, y: box.maxY),
        options: []
    )

    // Soft aqua ambient glow behind the mark.
    let glowGrad = CGGradient(
        colorsSpace: cs,
        colors: [color(0x4BE2F2, alpha: 0.30), color(0x4BE2F2, alpha: 0.10), color(0x4BE2F2, alpha: 0.0)] as CFArray,
        locations: [0.0, 0.45, 1.0]
    )!
    let glowCenter = CGPoint(x: box.midX, y: box.midY + box.height * 0.05)
    ctx.drawRadialGradient(
        glowGrad,
        startCenter: glowCenter,
        startRadius: 0,
        endCenter: glowCenter,
        endRadius: box.width * 0.62,
        options: []
    )

    // Subtle crisp glass inner rim.
    ctx.addPath(squircle)
    ctx.setStrokeColor(color(0xFFFFFF, alpha: 0.14))
    ctx.setLineWidth(max(1.0, s * 0.008))
    ctx.strokePath()

    // Screen Dive dive mark in a 64-unit design box:
    //   head  circle centre (32, 20.6) r 4.3
    //   upper chevron (21.5, 15.2) -> (32, 26.0) -> (42.5, 15.2), width 4.3
    //   main chevron  (15.0, 26.4) -> (32, 43.6) -> (49.0, 26.4), width 6.2
    // The glyph's own bounds span y 16.3..46.7 (centre 31.5), x 11.9..52.1.
    let m = box.width * 0.94
    let origin = CGPoint(x: box.midX - m * 0.5, y: box.midY - m * (31.5 / 64.0))
    func pt(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
        CGPoint(x: origin.x + x * m / 64.0, y: origin.y + y * m / 64.0)
    }
    let markGrad = CGGradient(
        colorsSpace: cs,
        colors: [color(0x96F6FF), color(0x4BE2F2), color(0x0A8AA3), color(0x066278)] as CFArray,
        locations: [0.0, 0.42, 0.8, 1.0]
    )!
    let gradStart = pt(32, 13)
    let gradEnd = pt(32, 48)

    func fillStroke(_ points: [CGPoint], width: CGFloat, alpha: CGFloat) {
        ctx.saveGState()
        ctx.setAlpha(alpha)
        ctx.setLineWidth(width)
        ctx.setLineCap(.round)
        ctx.setLineJoin(.round)
        ctx.move(to: points[0])
        for p in points.dropFirst() { ctx.addLine(to: p) }
        ctx.replacePathWithStrokedPath()
        ctx.clip()
        ctx.drawLinearGradient(markGrad, start: gradStart, end: gradEnd, options: [])
        ctx.restoreGState()
    }

    func fillHead(alpha: CGFloat) {
        let c = pt(32, 20.6)
        let r = 4.3 * m / 64.0
        ctx.saveGState()
        ctx.setAlpha(alpha)
        ctx.addEllipse(in: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r))
        ctx.clip()
        ctx.drawLinearGradient(markGrad, start: gradStart, end: gradEnd, options: [])
        ctx.restoreGState()
    }

    func drawMark(glow: Bool) {
        ctx.saveGState()
        if glow {
            ctx.setShadow(offset: .zero, blur: m * 0.06, color: color(0x4BE2F2, alpha: 0.65))
        }
        fillStroke([pt(21.5, 15.2), pt(32, 26.0), pt(42.5, 15.2)], width: 4.3 * m / 64.0, alpha: 0.72)
        fillStroke([pt(15.0, 26.4), pt(32, 43.6), pt(49.0, 26.4)], width: 6.2 * m / 64.0, alpha: 1.0)
        fillHead(alpha: 1.0)
        ctx.restoreGState()
    }

    drawMark(glow: true)
    drawMark(glow: false)
    ctx.restoreGState()  // unclip tile

    NSGraphicsContext.restoreGraphicsState()
    return rep
}

let fm = FileManager.default
let tmpDir = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("ScreenDive-\(ProcessInfo.processInfo.processIdentifier).iconset")
try? fm.removeItem(at: tmpDir)
try fm.createDirectory(at: tmpDir, withIntermediateDirectories: true)

// iconset names: icon_<pt>x<pt>.png and the 2x variant with an "@2x" suffix.
let specs: [(String, Int)] = [16, 32, 128, 256, 512].flatMap { pt in
    [1, 2].map { scale in ("icon_\(pt)x\(pt)\(scale == 2 ? "@" + "2x" : "").png", pt * scale) }
}

for (name, px) in specs {
    let rep = drawIcon(size: px)
    let data = rep.representation(using: .png, properties: [:])!
    try data.write(to: tmpDir.appendingPathComponent(name))
}

let outURL = URL(fileURLWithPath: outPath)
try fm.createDirectory(at: outURL.deletingLastPathComponent(), withIntermediateDirectories: true)

let proc = Process()
proc.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
proc.arguments = ["-c", "icns", tmpDir.path, "-o", outURL.path]
try proc.run()
proc.waitUntilExit()
guard proc.terminationStatus == 0 else {
    fputs("iconutil failed with status \(proc.terminationStatus)\n", stderr)
    exit(1)
}

// Keep a 512px preview copy only if SCREENDIVE_ICON_PREVIEW is set.
if let preview = ProcessInfo.processInfo.environment["SCREENDIVE_ICON_PREVIEW"], !preview.isEmpty {
    try? fm.removeItem(atPath: preview)
    try fm.copyItem(at: tmpDir.appendingPathComponent("icon_512x512.png"), to: URL(fileURLWithPath: preview))
}

try? fm.removeItem(at: tmpDir)
print("wrote \(outURL.path)")
