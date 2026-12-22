import Capacitor
import KakaoSDKAuth
import UIKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = ShellContainerViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        // 카카오톡에서 로그인하고 돌아오는 주소(kakao<네이티브 앱 키>://oauth) — 카카오 SDK 가 받는다. 웹(appUrlOpen)으로는 넘기지 않는다
        let kakao = URLContexts.filter { AuthApi.isKakaoTalkLoginUrl($0.url) }
        for context in kakao { _ = AuthController.handleOpenUrl(url: context.url) }
        let rest = URLContexts.subtracting(kakao)
        if !rest.isEmpty { SceneDelegateProxy.shared.scene(scene, openURLContexts: rest) }
    }

    // 유니버설 링크(카카오톡 등에서 누른 artlink.cc 링크) — Capacitor App 플러그인이 appUrlOpen 으로 웹에 넘긴다(native.ts openPath)
    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
