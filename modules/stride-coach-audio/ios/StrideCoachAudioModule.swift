import AVFoundation
import ExpoModulesCore
import Speech

public final class StrideCoachAudioModule: Module {
  private struct AudioSettings {
    let category: AVAudioSession.Category
    let mode: AVAudioSession.Mode
    let options: AVAudioSession.CategoryOptions
    let allowsHaptics: Bool
  }

  private var savedSettings: AudioSettings?

  public func definition() -> ModuleDefinition {
    Name("StrideCoachAudio")

    Function("supportsOfflineSpeech") { (languageTag: String) -> Bool in
      guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: languageTag)) else {
        return false
      }
      return recognizer.supportsOnDeviceRecognition && recognizer.isAvailable
    }

    Function("prepareAudio") { (hapticsEnabled: Bool) throws in
      let session = AVAudioSession.sharedInstance()
      self.savedSettings = AudioSettings(
        category: session.category,
        mode: session.mode,
        options: session.categoryOptions,
        allowsHaptics: session.allowHapticsAndSystemSoundsDuringRecording
      )
      if hapticsEnabled {
        try session.setAllowHapticsAndSystemSoundsDuringRecording(true)
      }
    }

    Function("restoreAudio") {
      let session = AVAudioSession.sharedInstance()
      guard let settings = self.savedSettings else { return }
      self.savedSettings = nil
      try? session.setAllowHapticsAndSystemSoundsDuringRecording(settings.allowsHaptics)
      if session.category == .playAndRecord && session.mode == .measurement {
        try? session.setCategory(settings.category, mode: settings.mode, options: settings.options)
      }
    }
  }
}
