import Capacitor
import FirebaseCore
import FirebaseMessaging
import UIKit

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // 푸시(FCM) — GoogleService-Info.plist 가 들어 있는 빌드에서만 켠다. 없이 configure() 를 부르면 앱이 죽는다.
        // 파일은 커밋하지 않는다(.gitignore) — 있으면 빌드 단계 'Copy GoogleService-Info.plist' 가 앱에 넣는다.
        // 웹은 ArtLinkShell.info().push 로 이 앱이 푸시를 받을 수 있는지 본다.
        if Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil {
            FirebaseApp.configure()
        }
        return true
    }

    // ─── 푸시 토큰 ───
    // 서버(backend lib/push.ts)는 FCM 으로만 보낸다. iOS 가 주는 APNs 토큰을 FCM 토큰으로 바꿔 Capacitor 푸시 플러그인에 넘긴다
    // (플러그인이 'registration' 이벤트로 웹에 전달 → native.ts sendToken → PUT /api/push/tokens).

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        guard FirebaseApp.app() != nil else {
            NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: PushSetupError.noFirebase)
            return
        }
        Messaging.messaging().apnsToken = deviceToken
        Messaging.messaging().token { token, error in
            if let token = token {
                NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: token)
            } else {
                NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error ?? PushSetupError.noToken)
            }
        }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

enum PushSetupError: Error {
    case noFirebase
    case noToken
}
