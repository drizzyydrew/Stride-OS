import ActivityKit
import Foundation

public struct StrideStrengthActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    public var elapsedSeconds: Int
    public var currentExercise: String
    public var nextExercise: String
    public var setsCompleted: Int
    public var totalSets: Int
    public var isPaused: Bool
    public var workoutInstanceId: String?
    public var clockAt: Double?
    public var exerciseNumber: Int?
    public var nextExerciseNumber: Int?
    public var setNumber: Int?
    public var setCount: Int?
    public var exerciseId: String?
    public var setId: String?
    public var restEndsAt: Double?
    public var restExerciseId: String?
    public var restSetId: String?
    public var restStartedAt: Double?
    public var isFinishing: Bool?

    public init(
      elapsedSeconds: Int,
      currentExercise: String,
      nextExercise: String,
      setsCompleted: Int,
      totalSets: Int,
      isPaused: Bool = false,
      workoutInstanceId: String? = nil,
      clockAt: Double? = nil,
      exerciseNumber: Int? = nil,
      nextExerciseNumber: Int? = nil,
      setNumber: Int? = nil,
      setCount: Int? = nil,
      exerciseId: String? = nil,
      setId: String? = nil,
      restEndsAt: Double? = nil,
      restExerciseId: String? = nil,
      restSetId: String? = nil,
      restStartedAt: Double? = nil,
      isFinishing: Bool? = nil
    ) {
      self.elapsedSeconds = elapsedSeconds
      self.currentExercise = currentExercise
      self.nextExercise = nextExercise
      self.setsCompleted = setsCompleted
      self.totalSets = totalSets
      self.isPaused = isPaused
      self.workoutInstanceId = workoutInstanceId
      self.clockAt = clockAt
      self.exerciseNumber = exerciseNumber
      self.nextExerciseNumber = nextExerciseNumber
      self.setNumber = setNumber
      self.setCount = setCount
      self.exerciseId = exerciseId
      self.setId = setId
      self.restEndsAt = restEndsAt
      self.restExerciseId = restExerciseId
      self.restSetId = restSetId
      self.restStartedAt = restStartedAt
      self.isFinishing = isFinishing
    }
  }

  public var workoutName: String

  public init(workoutName: String) {
    self.workoutName = workoutName
  }
}
