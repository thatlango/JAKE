import XCTest
import Foundation
@testable import FocusCore

final class FocusPolicyTests: XCTestCase {
    let now = Date(timeIntervalSince1970: 1_800_000_000)
    func testBounds() {
        XCTAssertFalse(FocusPolicy.validMinutes(4)); XCTAssertTrue(FocusPolicy.validMinutes(5))
        XCTAssertTrue(FocusPolicy.validMinutes(240)); XCTAssertFalse(FocusPolicy.validMinutes(241))
    }
    func testDeadlineUsesBothClocks() throws {
        let s = try XCTUnwrap(FocusSession(profile: .deepWork, minutes: 5, task: "Task", hideApps: true, requestSystemFocus: false, now: now, uptime: 100))
        XCTAssertEqual(s.remaining(now: now.addingTimeInterval(100), uptime: 200), 200)
        XCTAssertEqual(s.remaining(now: now.addingTimeInterval(-3600), uptime: 400), 0)
        XCTAssertEqual(s.remaining(now: now.addingTimeInterval(301), uptime: 101), 0)
        XCTAssertEqual(s.remaining(now: now, uptime: 1), 0)
        XCTAssertEqual(s.elapsedMinutes(now: now.addingTimeInterval(600), uptime: 700), 5)
    }
    func testProtectedApps() {
        XCTAssertFalse(FocusPolicy.canHide("com.apple.Terminal"))
        XCTAssertFalse(FocusPolicy.canHide("COM.APPLE.finder"))
        XCTAssertFalse(FocusPolicy.canHide("org.tukutuku.jakeos.focus"))
        XCTAssertFalse(FocusPolicy.canHide("com.microsoft.VSCode"))
        XCTAssertTrue(FocusPolicy.canHide("com.example.distraction"))
    }
    func testCountdown() {
        XCTAssertEqual(FocusPolicy.countdown(90), "00:01:30")
        XCTAssertEqual(FocusPolicy.countdown(-1), "00:00:00")
        XCTAssertEqual(FocusPolicy.countdown(3600), "01:00:00")
    }
    func testCodable() throws {
        let s = try XCTUnwrap(FocusSession(profile: .writing, minutes: 25, task: "Draft", hideApps: false, requestSystemFocus: true, now: now, uptime: 100))
        XCTAssertEqual(try JSONDecoder().decode(FocusSession.self, from: JSONEncoder().encode(s)), s)
    }
}
