import ActivityKit
import Foundation
import UserNotifications

/// The small native projection is usable while the phone's JS runtime is suspended.
struct StrideStrengthSet: Codable, Equatable {
  let exerciseId: String
  let exerciseName: String
  let exerciseNumber: Int
  let exerciseCount: Int
  let setId: String
  let setNumber: Int
  let setCount: Int
  let restSeconds: Int
}

struct StrideStrengthRest: Codable, Equatable {
  let workoutId: String
  let exerciseId: String
  let setId: String
  let endsAt: Double
  let exerciseNumber: Int?
  let exerciseCount: Int?
}

struct StrideStrengthStepReceipt: Codable, Equatable {
  let id: String
  let workoutInstanceId: String
  let exerciseId: String
  let setId: String
  let action: String
  let now: Double
  let restEndsAt: Double?
}

struct StrideStrengthProjection: Codable {
  let workoutInstanceId: String
  let workoutName: String
  var snapshotAt: Double
  var elapsedSeconds: Int
  var clockAt: Double
  var isPaused: Bool
  var sets: [StrideStrengthSet]
  var restTimer: StrideStrengthRest?
  var hapticsEnabled: Bool
  var receipts: [StrideStrengthStepReceipt] = []
  var isFinishing = false

  enum CodingKeys: String, CodingKey {
    case workoutInstanceId, workoutName, snapshotAt, elapsedSeconds, clockAt, isPaused, sets, restTimer, hapticsEnabled, receipts, isFinishing
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    workoutInstanceId = try c.decode(String.self, forKey: .workoutInstanceId)
    workoutName = try c.decode(String.self, forKey: .workoutName)
    snapshotAt = try c.decode(Double.self, forKey: .snapshotAt)
    elapsedSeconds = try c.decode(Int.self, forKey: .elapsedSeconds)
    clockAt = try c.decodeIfPresent(Double.self, forKey: .clockAt) ?? snapshotAt
    isPaused = try c.decode(Bool.self, forKey: .isPaused)
    sets = try c.decode([StrideStrengthSet].self, forKey: .sets)
    restTimer = try c.decodeIfPresent(StrideStrengthRest.self, forKey: .restTimer)
    hapticsEnabled = try c.decode(Bool.self, forKey: .hapticsEnabled)
    receipts = try c.decodeIfPresent([StrideStrengthStepReceipt].self, forKey: .receipts) ?? []
    isFinishing = try c.decodeIfPresent(Bool.self, forKey: .isFinishing) ?? false
  }

  mutating func receive(_ phone: StrideStrengthProjection) {
    guard phone.workoutInstanceId == workoutInstanceId, phone.snapshotAt >= snapshotAt else { return }
    let accepted = receipts
    let finishing = isFinishing
    let completed = Set(accepted.filter { $0.action == "next" }.map(\.setId))
    let currentRest = restTimer
    let currentClockAt = clockAt
    let currentElapsed = elapsedSeconds
    let paused = isPaused
    self = phone
    receipts = accepted
    isFinishing = finishing
    sets.removeAll { completed.contains($0.setId) }
    if accepted.contains(where: { $0.action == "next" || $0.action == "skip_rest" }) {
      restTimer = currentRest
    }
    if accepted.contains(where: { $0.action == "pause" || $0.action == "resume" }) {
      clockAt = currentClockAt
      elapsedSeconds = currentElapsed
      isPaused = paused
    }
  }

  mutating func perform(action: String, exerciseId: String, setId: String, now: Double) -> Bool {
    guard now.isFinite, !isFinishing, receipts.count < 250 else { return false }
    var restEndsAt: Double?
    switch action {
    case "next":
      guard !isPaused, restTimer.map({ $0.endsAt <= now }) ?? true,
        let set = sets.first, set.exerciseId == exerciseId, set.setId == setId else { return false }
      sets.removeFirst()
      restTimer = set.restSeconds > 0
        ? StrideStrengthRest(workoutId: workoutInstanceId, exerciseId: exerciseId, setId: setId,
            endsAt: now + Double(set.restSeconds) * 1000, exerciseNumber: set.exerciseNumber, exerciseCount: set.exerciseCount)
        : nil
      restEndsAt = restTimer?.endsAt
    case "skip_rest":
      guard !isPaused, let rest = restTimer, rest.exerciseId == exerciseId, rest.setId == setId else { return false }
      restTimer = nil
    case "pause":
      guard !isPaused else { return false }
      elapsedSeconds += max(0, Int((now - clockAt) / 1000))
      isPaused = true
      clockAt = now
    case "resume":
      guard isPaused else { return false }
      isPaused = false
      clockAt = now
    default:
      return false
    }
    receipts.append(StrideStrengthStepReceipt(
      id: UUID().uuidString, workoutInstanceId: workoutInstanceId, exerciseId: exerciseId,
      setId: setId, action: action, now: now, restEndsAt: restEndsAt
    ))
    return true
  }

  func content(at now: Double) -> StrideStrengthActivityAttributes.ContentState {
    let rest = isFinishing ? nil : restTimer.flatMap { $0.endsAt > now ? $0 : nil }
    let restingReceipt = rest.flatMap { timer in receipts.last { $0.action == "next" && $0.setId == timer.setId } }
    let step = isFinishing ? nil : sets.first
    let upcomingExercise = sets.first { $0.exerciseId != step?.exerciseId }
    return StrideStrengthActivityAttributes.ContentState(
      elapsedSeconds: elapsedSeconds,
      currentExercise: isFinishing ? "Finishing…" : step?.exerciseName ?? "Sets complete",
      nextExercise: upcomingExercise?.exerciseName ?? "",
      setsCompleted: 0,
      totalSets: rest?.exerciseCount ?? step?.exerciseCount ?? 0,
      isPaused: isPaused,
      workoutInstanceId: workoutInstanceId,
      clockAt: clockAt / 1000,
      exerciseNumber: rest?.exerciseNumber ?? step?.exerciseNumber,
      nextExerciseNumber: step?.exerciseNumber,
      setNumber: step?.setNumber,
      setCount: step?.setCount,
      exerciseId: step?.exerciseId,
      setId: step?.setId,
      restEndsAt: rest.map { $0.endsAt / 1000 },
      restExerciseId: rest?.exerciseId,
      restSetId: rest?.setId,
      restStartedAt: restingReceipt.map { $0.now / 1000 },
      isFinishing: isFinishing
    )
  }
}

/// Both LiveActivityIntent and WCSession run their work in the iPhone app process.
/// All updates share the main actor; receipts stay on disk until the owner-scoped JS store verifies its write.
@available(iOS 16.2, *)
@MainActor
public enum StrideStrengthControl {
  private static let noticeID = "StrideOS.strengthRest"
  private static var restRefresh: Task<Void, Never>?
  private static var file: URL? {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.mooremovement.strideos")?
      .appendingPathComponent("stride-strength-session.json")
  }

  private static var milliseconds: Double { Date().timeIntervalSince1970 * 1000 }
  private static func read() -> StrideStrengthProjection? {
    guard let file, let data = try? Data(contentsOf: file) else { return nil }
    return try? JSONDecoder().decode(StrideStrengthProjection.self, from: data)
  }

  private static func write(_ value: StrideStrengthProjection) -> Bool {
    guard let file, let data = try? JSONEncoder().encode(value) else { return false }
    do { try data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]); return true }
    catch { return false }
  }

  public static func replace(_ payload: [String: Any], mayStart: Bool) async throws -> String? {
    let bytes = try JSONSerialization.data(withJSONObject: payload)
    let phone = try JSONDecoder().decode(StrideStrengthProjection.self, from: bytes)
    guard !phone.workoutInstanceId.isEmpty else { return nil }
    var state = phone
    let previous = read()
    if var existing = previous, existing.workoutInstanceId == phone.workoutInstanceId {
      existing.receive(phone)
      state = existing
    } else if !mayStart {
      return nil
    }
    guard write(state) else { return nil }
    if previous?.restTimer != state.restTimer { scheduleRest(state) }
    let activities = Activity<StrideStrengthActivityAttributes>.activities
    if let existing = activities.first(where: { $0.content.state.workoutInstanceId == state.workoutInstanceId }) {
      await refresh(existing, from: state)
      return existing.id
    }
    guard mayStart, ActivityAuthorizationInfo().areActivitiesEnabled else { return nil }
    for activity in activities {
      await activity.end(ActivityContent(state: activity.content.state, staleDate: nil), dismissalPolicy: .immediate)
    }
    guard read()?.workoutInstanceId == state.workoutInstanceId else { return nil }
    let activity = try Activity.request(
      attributes: StrideStrengthActivityAttributes(workoutName: state.workoutName),
      content: activityContent(state),
      pushType: nil
    )
    return activity.id
  }

  private static func activityContent(_ state: StrideStrengthProjection) -> ActivityContent<StrideStrengthActivityAttributes.ContentState> {
    let view = state.content(at: milliseconds)
    return ActivityContent(state: view, staleDate: view.restEndsAt.map { Date(timeIntervalSince1970: $0) }, relevanceScore: 0.95)
  }

  private static func refresh(_ activity: Activity<StrideStrengthActivityAttributes>, from state: StrideStrengthProjection) async {
    await activity.update(activityContent(state))
  }

  private static func refresh(_ state: StrideStrengthProjection) async {
    if let activity = Activity<StrideStrengthActivityAttributes>.activities.first(where: { $0.content.state.workoutInstanceId == state.workoutInstanceId }) {
      await refresh(activity, from: state)
    }
  }

  public static func end(workoutInstanceId: String) async {
    if read()?.workoutInstanceId == workoutInstanceId {
      if let file { try? FileManager.default.removeItem(at: file) }
      restRefresh?.cancel()
      UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [noticeID])
    }
    for activity in Activity<StrideStrengthActivityAttributes>.activities where activity.content.state.workoutInstanceId == workoutInstanceId {
      await activity.end(ActivityContent(state: activity.content.state, staleDate: nil), dismissalPolicy: .immediate)
    }
  }

  public static func setFinishing(workoutInstanceId: String, finishing: Bool) async -> Bool {
    guard var state = read(), state.workoutInstanceId == workoutInstanceId else { return true }
    state.isFinishing = finishing
    guard write(state) else { return false }
    if finishing {
      restRefresh?.cancel()
      UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [noticeID])
    } else if let rest = state.restTimer, rest.endsAt > milliseconds {
      scheduleRest(state)
    }
    await refresh(state)
    return true
  }

  public static func pending() -> [[String: Any]] {
    guard let state = read(), let data = try? JSONEncoder().encode(state.receipts) else { return [] }
    return (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] ?? []
  }

  public static func acknowledge(_ ids: [String], workoutInstanceId: String) {
    guard var state = read(), state.workoutInstanceId == workoutInstanceId else { return }
    let ids = Set(ids)
    state.receipts.removeAll { ids.contains($0.id) }
    _ = write(state)
  }

  public static func perform(workoutInstanceId: String, exerciseId: String, setId: String, action: String) async -> [String: Any] {
    guard var state = read(), state.workoutInstanceId == workoutInstanceId else {
      return ["accepted": false, "reason": "Open the active strength workout on iPhone."]
    }
    if action == "status" { return watchSnapshot(state, accepted: true) }
    let previous = state
    let now = milliseconds
    guard state.perform(action: action, exerciseId: exerciseId, setId: setId, now: now), write(state) else {
      var response = watchSnapshot(previous, accepted: false)
      response["reason"] = "Set changes were not saved. Check the current workout and try again."
      return response
    }
    if action == "next" || action == "skip_rest" { scheduleRest(state) }
    await refresh(state)
    guard let latest = read(), latest.workoutInstanceId == workoutInstanceId else {
      return ["accepted": false, "reason": "The active iPhone workout changed."]
    }
    return watchSnapshot(latest, accepted: true)
  }

  private static func watchSnapshot(_ state: StrideStrengthProjection, accepted: Bool) -> [String: Any] {
    let view = state.content(at: milliseconds)
    var response: [String: Any] = [
      "accepted": accepted, "workoutInstanceId": state.workoutInstanceId, "exerciseName": view.currentExercise,
      "exerciseNumber": view.exerciseNumber ?? 0, "exerciseCount": view.totalSets, "exerciseId": view.exerciseId ?? "",
      "setId": view.setId ?? "", "setNumber": view.setNumber ?? 0, "setCount": view.setCount ?? 0,
      "hapticsEnabled": state.hapticsEnabled, "isPaused": state.isPaused,
    ]
    if !state.isFinishing, let rest = state.restTimer, rest.endsAt > milliseconds {
      response["restEndsAt"] = rest.endsAt
      response["restExerciseId"] = rest.exerciseId
      response["restSetId"] = rest.setId
    }
    return response
  }

  private static func scheduleRest(_ state: StrideStrengthProjection) {
    restRefresh?.cancel()
    let center = UNUserNotificationCenter.current()
    center.removePendingNotificationRequests(withIdentifiers: [noticeID])
    guard !state.isFinishing, let rest = state.restTimer, rest.endsAt > milliseconds else { return }
    let seconds = max(1, (rest.endsAt - milliseconds) / 1000)
    restRefresh = Task { @MainActor in
      if state.hapticsEnabled {
        let settings = await center.notificationSettings()
        if !Task.isCancelled, settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional {
          let content = UNMutableNotificationContent()
          content.title = "Rest complete"
          content.body = state.sets.isEmpty ? "All sets are logged." : "Your next set is ready."
          content.sound = .default
          try? await center.add(UNNotificationRequest(identifier: noticeID, content: content,
            trigger: UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)))
        }
      }
      do { try await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000)) } catch { return }
      guard let latest = read(), latest.workoutInstanceId == state.workoutInstanceId,
        latest.restTimer == rest else { return }
      await refresh(latest)
    }
  }
}
