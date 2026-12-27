// Finds the garment in a photo with Apple's on-device Vision and saves its mask.
// Usage: swift cutout.swift photo.jpg mask.png
import CoreImage
import Foundation
import Vision

let paths = CommandLine.arguments
let photo = CIImage(contentsOf: URL(fileURLWithPath: paths[1]), options: [.applyOrientationProperty: true])!
let handler = VNImageRequestHandler(ciImage: photo)
let request = VNGenerateForegroundInstanceMaskRequest()
try handler.perform([request])

guard let found = request.results?.first else { fatalError("No garment found in \(paths[1])") }
let mask = try found.generateScaledMaskForImage(forInstances: found.allInstances, from: handler)
try CIContext().writePNGRepresentation(
  of: CIImage(cvPixelBuffer: mask),
  to: URL(fileURLWithPath: paths[2]),
  format: .L8,
  colorSpace: CGColorSpace(name: CGColorSpace.linearGray)!
)
