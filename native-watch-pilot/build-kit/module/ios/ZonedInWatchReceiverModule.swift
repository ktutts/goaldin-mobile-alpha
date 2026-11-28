import ExpoModulesCore
import UIKit
import HealthKit

// All state is main-queue confined. No disk storage, identifiers or network.
@available(iOS 17.0, *)
final class ZonedInWorkoutReceiver: NSObject, HKWorkoutSessionDelegate {
    static let shared = ZonedInWorkoutReceiver()
    private let store = HKHealthStore()
    private var session: HKWorkoutSession?
    private var enabled = false
    private var installed = false
    private var status = "off"
    private var latest: WatchPacket?
    private var newestAt: Double = 0
    func installAtLaunch() {
        guard !installed, HKHealthStore.isHealthDataAvailable() else { return }
        installed = true
        store.workoutSessionMirroringStartHandler = { [weak self] remote in
            DispatchQueue.main.async {
                guard let self, self.enabled else { return }
                self.session?.delegate = nil
                self.session = remote; remote.delegate = self
                self.latest = nil; self.newestAt = 0
                self.status = remote.state == .paused ? "paused" : "waiting"
            }
        }
    }
    func enable() -> Bool {
        guard HKHealthStore.isHealthDataAvailable() else { return false }
        installAtLaunch(); disconnect(); enabled = true; status = "waiting"; return installed
    }
    func disconnect(_ reason: String = "off") {
        enabled = false; session?.delegate = nil; session = nil; latest = nil; newestAt = 0; status = reason
    }
    func snapshot() -> String {
        var result: [String: Any] = ["status": status]
        if enabled, status == "live", let p = latest,
           let encoded = try? JSONEncoder().encode(p), WatchPacket.validated(encoded) != nil {
            result["packet"] = ["v": p.v, "kind": p.kind, "bpm": p.bpm, "at": p.at]
        } else if status == "live" { result["status"] = "waiting"; latest = nil }
        guard let data = try? JSONSerialization.data(withJSONObject: result), let json = String(data: data, encoding: .utf8) else { return "{\"status\":\"off\"}" }
        return json
    }
    func workoutSession(_ workoutSession: HKWorkoutSession, didReceiveDataFromRemoteWorkoutSession data: [Data]) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.enabled, self.session === workoutSession, workoutSession.state == .running else { return }
            guard let p = data.compactMap({ WatchPacket.validated($0) }).max(by: { $0.at < $1.at }), p.at > self.newestAt else { return }
            self.newestAt = p.at; self.latest = p; self.status = "live"
        }
    }
    func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState, from fromState: HKWorkoutSessionState, date: Date) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.enabled, self.session === workoutSession else { return }
            self.latest = nil
            if toState == .ended { self.disconnect("ended") }
            else if toState == .paused { self.status = "paused" }
            else { self.status = "waiting" }
        }
    }
    func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
        DispatchQueue.main.async { [weak self] in guard let self, self.session === workoutSession else { return }; self.disconnect("lost") }
    }
    func workoutSession(_ workoutSession: HKWorkoutSession, didDisconnectFromRemoteDeviceWithError error: Error?) {
        DispatchQueue.main.async { [weak self] in guard let self, self.session === workoutSession else { return }; self.disconnect("lost") }
    }
}

public class ZonedInWatchAppDelegateSubscriber: ExpoAppDelegateSubscriber {
    public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        if #available(iOS 17.0, *) { ZonedInWorkoutReceiver.shared.installAtLaunch() }
        return true
    }
}

public class ZonedInWatchReceiverModule: Module {
    public func definition() -> ModuleDefinition {
        Name("ZonedInWatchReceiver")
        AsyncFunction("enableReceiving") { () -> Bool in
            if #available(iOS 17.0, *) { return ZonedInWorkoutReceiver.shared.enable() }; return false
        }.runOnQueue(.main)
        AsyncFunction("snapshot") { () -> String in
            if #available(iOS 17.0, *) { return ZonedInWorkoutReceiver.shared.snapshot() }; return "{\"status\":\"off\"}"
        }.runOnQueue(.main)
        AsyncFunction("disconnect") {
            if #available(iOS 17.0, *) { ZonedInWorkoutReceiver.shared.disconnect() }
        }.runOnQueue(.main)
    }
}
