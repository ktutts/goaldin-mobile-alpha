import Foundation
import HealthKit

// Prototype native adapter. Host must install the mirroring handler at launch,
// expose explicit opt-in controls, and bridge these callbacks to the LIVE engine.
@available(iOS 17.0, *)
final class PhoneWorkoutReceiver: NSObject, HKWorkoutSessionDelegate {
    private let store = HKHealthStore()
    private var session: HKWorkoutSession?
    private var enabled = false
    var onReading: ((WatchPacket?) -> Void)?
    var onStatus: ((String) -> Void)?
    func installAtLaunch() {
        store.workoutSessionMirroringStartHandler = { [weak self] remote in
            DispatchQueue.main.async {
                guard let self, self.enabled else { return }
                self.session?.delegate = nil
                self.session = remote; remote.delegate = self
                self.onReading?(nil); self.onStatus?("Waiting for a live sample")
            }
        }
    }
    func enableReceiving() { enabled = true; onStatus?("Open the companion on your watch and start a workout") }
    func disconnect() { enabled = false; session?.delegate = nil; session = nil; onReading?(nil); onStatus?("Disconnected") }
    func workoutSession(_ workoutSession: HKWorkoutSession, didReceiveDataFromRemoteWorkoutSession data: [Data]) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.enabled, self.session === workoutSession else { return }
            if let newest = data.compactMap({WatchPacket.validated($0)}).max(by: {$0.at < $1.at}) { self.onReading?(newest); self.onStatus?("Live Apple Watch") }
        }
    }
    func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState, from fromState: HKWorkoutSessionState, date: Date) {
        DispatchQueue.main.async { [weak self] in guard let self, self.session === workoutSession else { return }; if toState == .ended { self.disconnect() } }
    }
    func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
        DispatchQueue.main.async { [weak self] in guard let self, self.session === workoutSession else { return }; self.disconnect(); self.onStatus?("Watch session failed") }
    }
    func workoutSession(_ workoutSession: HKWorkoutSession, didDisconnectFromRemoteDeviceWithError error: Error?) {
        DispatchQueue.main.async { [weak self] in guard let self, self.session === workoutSession else { return }; self.disconnect(); self.onStatus?("Watch connection lost") }
    }
}
