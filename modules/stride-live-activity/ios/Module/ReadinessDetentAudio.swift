import AVFoundation
import Foundation

/// A short, quiet detent for an explicitly identified personal audio output.
final class ReadinessDetentAudio {
  static let shared = ReadinessDetentAudio()
  private var player: AVAudioPlayer?
  private var routeObserver: NSObjectProtocol?

  private init() {
    routeObserver = NotificationCenter.default.addObserver(
      forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main
    ) { [weak self] _ in
      if self?.hasHeadphones == false { self?.player?.stop() }
    }
  }

  private var hasHeadphones: Bool {
    let outputs = AVAudioSession.sharedInstance().currentRoute.outputs
    // Bluetooth A2DP/HFP can describe a speaker or a car. Sound stays off for
    // an ambiguous route. Wired and USB headsets reported as headphones qualify.
    return !outputs.isEmpty && outputs.allSatisfy { $0.portType == .headphones }
  }

  func play() {
    guard hasHeadphones else { return }
    if player == nil {
      player = try? AVAudioPlayer(data: Self.click)
      player?.prepareToPlay()
    }
    guard hasHeadphones else { return }
    player?.currentTime = 0
    player?.play()
  }

  private static let click: Data = {
    let rate = 48_000
    let count = 1_152
    var wav = Data()
    func append<T: FixedWidthInteger>(_ value: T) {
      var little = value.littleEndian
      withUnsafeBytes(of: &little) { wav.append(contentsOf: $0) }
    }
    wav.append(contentsOf: "RIFF".utf8); append(UInt32(36 + count * 2))
    wav.append(contentsOf: "WAVEfmt ".utf8); append(UInt32(16)); append(UInt16(1)); append(UInt16(1))
    append(UInt32(rate)); append(UInt32(rate * 2)); append(UInt16(2)); append(UInt16(16))
    wav.append(contentsOf: "data".utf8); append(UInt32(count * 2))
    for i in 0..<count {
      let time = Double(i) / Double(rate)
      let attack = min(1, Double(i) / 36)
      append(Int16(1450 * attack * exp(-time / 0.0056) * sin(2 * .pi * 1320 * time)))
    }
    return wav
  }()
}
