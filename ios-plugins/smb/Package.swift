// swift-tools-version: 5.9
import PackageDescription

// The name must match what Capacitor derives from package.json ("inkwell-smb-ios").
// AMSMB2 is pinned to 3.4.0: 4.x needs Swift 6.2 (newer Xcode than the build's macos-15 runner).
let package = Package(
    name: "InkwellSmbIos",
    platforms: [.iOS(.v15)],
    products: [
        .library(name: "InkwellSmbIos", targets: ["InkwellSmbPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0"),
        .package(url: "https://github.com/amosavian/AMSMB2.git", exact: "3.4.0")
    ],
    targets: [
        .target(
            name: "InkwellSmbPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                .product(name: "AMSMB2", package: "AMSMB2")
            ],
            path: "ios/Sources/InkwellSmbPlugin"
        )
    ]
)
