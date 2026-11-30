import SwiftUI

@main
struct RitmApp: App {
    var body: some Scene {
        WindowGroup {
            ScheduleWebView()
                .ignoresSafeArea(.container, edges: .bottom)
                .background(Color(red: 23 / 255, green: 18 / 255, blue: 15 / 255))
                .preferredColorScheme(.dark)
        }
    }
}
