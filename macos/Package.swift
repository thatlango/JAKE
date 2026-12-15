// swift-tools-version: 5.7
import PackageDescription

let package = Package(
    name: "JakeOSMac",
    platforms: [.macOS(.v12)],
    products: [.executable(name: "JakeOSFocus", targets: ["JakeOSFocus"])],
    targets: [
        .target(name: "FocusCore"),
        .executableTarget(name: "JakeOSFocus", dependencies: ["FocusCore"]),
        .testTarget(name: "FocusCoreTests", dependencies: ["FocusCore"])
    ]
)
