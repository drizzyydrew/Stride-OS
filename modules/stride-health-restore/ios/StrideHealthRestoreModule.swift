import BackgroundTasks
import ExpoModulesCore
import UIKit

public final class StrideHealthRestoreModule: Module {
  // All job state is accessed on the main queue.
  private var token: String?
  private var fallback = UIBackgroundTaskIdentifier.invalid
  private var taskIdentifier: String?
  private var finishContinued: ((Bool) -> Void)?
  private var reportContinued: ((Int, Int) -> Void)?
  private var lockObserver: NSObjectProtocol?
  private var lastProgress = (0, 0)

  public func definition() -> ModuleDefinition {
    Name("StrideHealthRestore")
    Events("onRestorePaused")

    OnDestroy { [weak self] in
      DispatchQueue.main.async {
        guard let self, let token = self.token else { return }
        self.finish(token: token, success: false)
      }
    }

    AsyncFunction("begin") { (token: String) in
      self.begin(token: token)
    }.runOnQueue(.main)

    AsyncFunction("progress") { (token: String, done: Int, total: Int) in
      guard token == self.token, total > 0 else { return }
      self.lastProgress = (done, total)
      self.reportContinued?(done, total)
    }.runOnQueue(.main)

    AsyncFunction("finish") { (token: String, success: Bool) in
      self.finish(token: token, success: success)
    }.runOnQueue(.main)
  }

  private func begin(token: String) {
    if let current = self.token { finish(token: current, success: false) }
    self.token = token
    lastProgress = (0, 0)
    lockObserver = NotificationCenter.default.addObserver(
      forName: UIApplication.protectedDataWillBecomeUnavailableNotification, object: nil, queue: .main
    ) { [weak self] _ in self?.pause(token: token) }

    fallback = UIApplication.shared.beginBackgroundTask(withName: "Restore Apple Health workouts") { [weak self] in
      DispatchQueue.main.async { self?.pause(token: token) }
    }
    guard #available(iOS 26.0, *), let bundleId = Bundle.main.bundleIdentifier else { return }
    let identifier = "\(bundleId).health-restore.\(UUID().uuidString)"
    let scheduler = BGTaskScheduler.shared
    let registered = scheduler.register(forTaskWithIdentifier: identifier, using: .main) { [weak self] task in
      guard let self, self.token == token, let continued = task as? BGContinuedProcessingTask else {
        task.setTaskCompleted(success: false)
        return
      }
      self.endFallback()
      continued.expirationHandler = { [weak self] in
        DispatchQueue.main.async { self?.pause(token: token) }
      }
      self.finishContinued = { success in continued.setTaskCompleted(success: success) }
      self.reportContinued = { done, total in
        continued.progress.totalUnitCount = Int64(total)
        continued.progress.completedUnitCount = Int64(min(done, total))
      }
      if self.lastProgress.1 > 0 { self.reportContinued?(self.lastProgress.0, self.lastProgress.1) }
    }
    guard registered else { return }

    let request = BGContinuedProcessingTaskRequest(identifier: identifier,
      title: "Restoring workouts", subtitle: "Apple Health to StrideOS")
    request.strategy = .fail
    do {
      try scheduler.submit(request)
      taskIdentifier = identifier
    } catch {
      // UIKit can still finish a short stretch of work in the background.
    }
  }

  private func pause(token: String) {
    guard self.token == token else { return }
    sendEvent("onRestorePaused", ["token": token])
    finish(token: token, success: false)
  }

  private func endFallback() {
    guard fallback != .invalid else { return }
    UIApplication.shared.endBackgroundTask(fallback)
    fallback = .invalid
  }

  private func finish(token: String, success: Bool) {
    guard self.token == token else { return }
    self.token = nil
    if let observer = lockObserver { NotificationCenter.default.removeObserver(observer) }
    lockObserver = nil
    if let complete = finishContinued {
      complete(success)
    } else if let identifier = taskIdentifier {
      BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: identifier)
    }
    finishContinued = nil
    reportContinued = nil
    taskIdentifier = nil
    endFallback()
  }
}
