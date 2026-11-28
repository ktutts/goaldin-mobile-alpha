import Foundation
import HealthKit
import SwiftUI

// Pilot only: watch-started session, user explicitly begins and ends.
// Compile on watchOS 10+; no GOAL'D IN account or network service required.
@available(watchOS 10.0, *)
final class WatchWorkoutPilot: NSObject, ObservableObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
    @Published private(set) var status = "Ready"
    @Published private(set) var bpm: Double? = nil
    @Published private(set) var active = false
    @Published private(set) var ending = false
    @Published private(set) var paused = false
    @Published private(set) var sampledAt: Date?
    private let store = HKHealthStore()
    private let heart = HKQuantityType.quantityType(forIdentifier: .heartRate)!
    private var session: HKWorkoutSession?
    private var builder: HKLiveWorkoutBuilder?
    private var mirrorReady = false
    private var generation = UUID()
    private var lastSent: Date?

    // UI calls on the main thread. Authorization does not prove read access;
    // only genuine builder samples may populate bpm.
    func start(activity: HKWorkoutActivityType = .functionalStrengthTraining) {
        guard session == nil, !active, HKHealthStore.isHealthDataAvailable() else { return }
        active = true; bpm = nil; status = "Requesting workout access"
        let token = UUID(); generation = token
        store.requestAuthorization(toShare: [HKObjectType.workoutType()], read: [heart]) { [weak self] ok, error in
            DispatchQueue.main.async {
                guard let self, self.generation == token else { return }
                guard ok, error == nil else { self.reset("Workout access unavailable"); return }
                self.begin(token, activity: activity)
            }
        }
    }
    private func begin(_ token: UUID, activity: HKWorkoutActivityType) {
        do {
            let configuration = HKWorkoutConfiguration()
            configuration.activityType = activity
            configuration.locationType = .unknown
            let workout = try HKWorkoutSession(healthStore: store, configuration: configuration)
            let live = workout.associatedWorkoutBuilder()
            live.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: configuration)
            workout.delegate = self; live.delegate = self
            session = workout; builder = live; lastSent = nil
            let now = Date(); workout.startActivity(with: now)
            live.beginCollection(withStart: now) { [weak self] ok, error in
                DispatchQueue.main.async {
                    guard let self, self.generation == token, self.session === workout, !self.ending else { return }
                    guard ok, error == nil else { self.abort("Workout could not start"); return }
                    self.status = "Waiting for heart rate"
                    workout.startMirroringToCompanionDevice { [weak self] ok, error in
                        DispatchQueue.main.async {
                            guard let self, self.generation == token, self.session === workout, !self.ending else { return }
                            self.mirrorReady = ok && error == nil
                            self.status = self.mirrorReady ? "Live · waiting for sample" : "Watch only · phone unavailable"
                        }
                    }
                }
            }
        } catch { reset("Workout could not start") }
    }
    func end(save: Bool = false) {
        guard !ending else { return }
        guard let workout = session, let live = builder else { reset("Ended"); return }
        ending = true
        let token = generation
        mirrorReady = false; bpm = nil; status = "Ending workout"; workout.end()
        live.endCollection(withEnd: Date()) { [weak self] ok, error in
            DispatchQueue.main.async {
                guard let self, self.generation == token, self.session === workout else { return }
                if ok && error == nil && save {
                    live.finishWorkout { [weak self] result, error in
                        DispatchQueue.main.async {
                            guard let self, self.generation == token else { return }
                            self.reset(result != nil && error == nil ? "Saved to Apple Health" : "Save failed")
                        }
                    }
                } else { live.discardWorkout(); self.reset(ok && error == nil ? "Ended · not saved" : "Workout ended with error") }
            }
        }
    }
    private func abort(_ message: String) {
        session?.end(); builder?.discardWorkout(); reset(message)
    }
    private func reset(_ message: String) {
        generation = UUID(); session = nil; builder = nil; mirrorReady = false; active = false; ending = false; paused = false; sampledAt = nil; bpm = nil; status = message
    }
    func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}
    func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
        guard collectedTypes.contains(heart), let stats = workoutBuilder.statistics(for: heart),
              let quantity = stats.mostRecentQuantity(), let interval = stats.mostRecentQuantityDateInterval() else { return }
        let reading = quantity.doubleValue(for: HKUnit.count().unitDivided(by: .minute()))
        let packet = WatchPacket(bpm: reading, at: interval.end)
        guard let data = try? JSONEncoder().encode(packet), WatchPacket.validated(data) != nil else { return }
        DispatchQueue.main.async { [weak self] in
            guard let self, self.builder === workoutBuilder, !self.ending, let workout = self.session, workout.state == .running else { return }
            self.bpm = reading; self.sampledAt = interval.end
            guard self.mirrorReady, self.lastSent != interval.end else { return }
            self.lastSent = interval.end
            workout.sendToRemoteWorkoutSession(data: data) { [weak self] ok, error in
                if !ok || error != nil { DispatchQueue.main.async { guard let self, self.session === workout else { return }; self.mirrorReady = false; self.status = "Phone connection lost" } }
            }
        }
    }
    func togglePause() { guard let session, !ending else { return }; if paused { session.resume() } else if session.state == .running { session.pause() } }
    func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState, from fromState: HKWorkoutSessionState, date: Date) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.session === workoutSession, !self.ending else { return }
            self.paused = toState == .paused; self.bpm = nil; self.sampledAt = nil
            if toState == .ended { self.builder?.discardWorkout(); self.reset("Workout ended") }
        }
    }
    func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
        DispatchQueue.main.async { [weak self] in guard let self, self.session === workoutSession else { return }; self.abort("Workout session failed") }
    }
    func workoutSession(_ workoutSession: HKWorkoutSession, didDisconnectFromRemoteDeviceWithError error: Error?) {
        DispatchQueue.main.async { [weak self] in guard let self, self.session === workoutSession else { return }; self.mirrorReady = false; self.status = "Phone connection lost" }
    }
}

@available(watchOS 10.0, *)
struct WatchWorkoutPilotView: View {
    @StateObject private var pilot = WatchWorkoutPilot()
    @State private var activity = HKWorkoutActivityType.functionalStrengthTraining
    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                Text("ZONE’D IN").font(.headline).foregroundStyle(.yellow)
                Text(pilot.status).font(.caption)
                if pilot.active {
                    TimelineView(.periodic(from: .now, by: 1)) { context in
                        let fresh = pilot.sampledAt.map { context.date.timeIntervalSince($0) <= 10 && context.date.timeIntervalSince($0) >= -2 } ?? false
                        Text(fresh && !pilot.paused ? (pilot.bpm.map { "\(Int($0.rounded())) BPM" } ?? "— BPM") : "— BPM").font(.title2)
                    }
                    Button(pilot.paused ? "Resume" : "Pause") { pilot.togglePause() }.disabled(pilot.ending)
                    Button("End · don't save") { pilot.end() }.disabled(pilot.ending)
                    Button("End & save") { pilot.end(save: true) }.disabled(pilot.ending)
                } else {
                    Picker("Workout", selection: $activity) {
                        Text("Strength").tag(HKWorkoutActivityType.functionalStrengthTraining)
                        Text("Walk").tag(HKWorkoutActivityType.walking)
                        Text("Run").tag(HKWorkoutActivityType.running)
                        Text("Cycle").tag(HKWorkoutActivityType.cycling)
                        Text("Row").tag(HKWorkoutActivityType.rowing)
                        Text("Other").tag(HKWorkoutActivityType.other)
                    }
                    Button("Start workout") { pilot.start(activity: activity) }.tint(.yellow)
                    Text("Enable the receiver in LIVE on your iPhone first.").font(.caption2)
                }
            }.padding(.vertical, 4)
        }
    }
}

@main
struct ZonedInWatchApp: App {
    var body: some Scene { WindowGroup { WatchWorkoutPilotView() } }
}
