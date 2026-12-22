import Capacitor
import FirebaseCore
import KakaoSDKAuth
import KakaoSDKCommon
import KakaoSDKUser
import UIKit
import WebKit

/**
 * ArtLink 껍데기 전용 플러그인 — iOS (2026-11-12). 안드로이드 짝은 android/…/ArtLinkShellPlugin.java, 웹 쪽 짝은 frontend/src/lib/native.ts.
 * 웹(artlink.cc)이 "이 앱이 무엇을 할 수 있는가"를 묻고, WKWebView 가 혼자 처리하지 못하는 일을 맡는다.
 *
 * ⚠️ 웹은 계속 배포되지만 이미 설치된 앱의 네이티브 코드는 그대로다. 웹이 새 네이티브 기능을 쓰려면
 *    info() 의 versionCode 를 보고 가를 것(옛 앱에서 없는 메서드를 부르면 실패한다). 두 플랫폼의 판 번호는 따로 간다 —
 *    웹은 `Capacitor.getPlatform()` 과 함께 볼 것.
 * ⚠️ 메서드 이름·돌려주는 값은 안드로이드와 같아야 한다(웹은 한 코드다) — frontend native.test.ts 가 두 소스를 대조한다.
 */
@objc(ArtLinkShellPlugin)
public class ArtLinkShellPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ArtLinkShellPlugin"
    public let jsName = "ArtLinkShell"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "info", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "kakaoLogin", returnType: CAPPluginReturnPromise)
    ]

    /** 같은 서버에 있어도 화면이 아니라 파일인 경로 — WKWebView 안에서 열면 돌아올 길이 없다(뒤로가기 버튼이 없다) */
    private static let filePathPrefixes = ["/uploads/"]

    override public func load() {
        // 카카오 SDK — 키는 Xcode 빌드 설정 KAKAO_NATIVE_APP_KEY 한 곳(Info.plist 가 그 값으로 URL 스킴 kakao<키> 도 만든다)
        if let key = Bundle.main.object(forInfoDictionaryKey: "KakaoNativeAppKey") as? String, !key.isEmpty {
            KakaoSDK.initSDK(appKey: key)
        }
    }

    /**
     * versionName·versionCode · push(이 앱에 Firebase 설정이 들어 있는가) · kakao(앱 카카오 로그인이 되는 판).
     * ⚠️ push=false 면 웹은 푸시를 등록하지 않는다 — GoogleService-Info.plist 없이 빌드한 앱은 FCM 토큰을 만들 수 없다
     *    (서버는 FCM 으로만 보낸다. APNs 토큰을 그대로 넘기면 서버가 쓸 수 없는 토큰이 쌓인다).
     */
    @objc func info(_ call: CAPPluginCall) {
        let bundle = Bundle.main
        let name = bundle.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        let code = Int(bundle.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "") ?? 0
        call.resolve([
            "versionName": name,
            "versionCode": code,
            "push": FirebaseApp.app() != nil,
            "kakao": true
        ])
    }

    /**
     * 카카오 로그인 — 폰의 카카오톡으로 바로(없거나 거기서 실패하면 카카오 계정 화면). 결과는 카카오 접근 토큰 —
     * 웹이 서버 POST /api/auth/kakao/native 로 넘기고, 서버가 우리 카카오 앱에서 나온 토큰인지 확인한 뒤 로그인시킨다.
     * 사용자가 취소하면 code=CANCELLED 로 실패(웹은 조용히 멈춘다). 카카오톡에서 돌아오는 주소(kakao<키>://oauth)는 SceneDelegate 가 받는다.
     */
    @objc func kakaoLogin(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let byAccount = {
                UserApi.shared.loginWithKakaoAccount { token, error in
                    Self.finishKakao(call, token: token, error: error)
                }
            }
            guard UserApi.isKakaoTalkLoginAvailable() else { byAccount(); return }
            UserApi.shared.loginWithKakaoTalk { token, error in
                if let error = error, !Self.isKakaoCancel(error) {
                    // 카카오톡에 로그인돼 있지 않은 등 — 카카오 계정 화면으로 이어 간다
                    byAccount()
                } else {
                    Self.finishKakao(call, token: token, error: error)
                }
            }
        }
    }

    private static func isKakaoCancel(_ error: Error) -> Bool {
        guard let sdkError = error as? SdkError else { return false }
        if case .ClientFailed(let reason, _) = sdkError, reason == .Cancelled { return true }
        return false
    }

    private static func finishKakao(_ call: CAPPluginCall, token: OAuthToken?, error: Error?) {
        if let error = error {
            if isKakaoCancel(error) {
                call.reject("카카오 로그인을 취소했어요.", "CANCELLED")
            } else {
                call.reject(error.localizedDescription.isEmpty ? "카카오 로그인에 실패했어요." : error.localizedDescription, "FAILED")
            }
            return
        }
        guard let token = token else {
            call.reject("카카오 로그인에 실패했어요.", "FAILED")
            return
        }
        call.resolve(["accessToken": token.accessToken])
    }

    /**
     * WKWebView 가 열려는 주소를 먼저 본다. 파일 내려받기만 맡고(사파리로 넘긴다) 나머지는 Capacitor 기본 규칙에 맡긴다
     * (우리 주소·allowNavigation 은 WebView 안, 그 밖의 http·tel·mailto 등은 시스템).
     * WKWebView 는 내려받기를 하지 않는다 — `<a download>`(첨부 파일·포트폴리오 파일)는 눌러도 아무 일이 없거나,
     * PDF·이미지면 앱 화면 자리에 그 파일이 떠서 돌아올 수 없다. blob:/data: 는 여기 오기 전에 웹이 직접 처리한다(native.ts saveFile).
     */
    @objc override public func shouldOverrideLoad(_ navigationAction: WKNavigationAction) -> NSNumber? {
        guard let url = navigationAction.request.url, Self.isHttp(url) else { return nil }
        let mainFrame = navigationAction.targetFrame == nil || navigationAction.targetFrame?.isMainFrame == true
        guard mainFrame else { return nil }
        if navigationAction.shouldPerformDownload || (isAppHost(url) && Self.filePathPrefixes.contains { url.path.hasPrefix($0) }) {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
            return true
        }
        return nil
    }

    /** 앱이 띄우는 우리 서버(server.url — 실서버 artlink.cc, 개발 때 localhost:5173)인가 */
    private func isAppHost(_ url: URL) -> Bool {
        guard let app = bridge?.config.serverURL.host, let host = url.host else { return false }
        return app.caseInsensitiveCompare(host) == .orderedSame
    }

    private static func isHttp(_ url: URL) -> Bool {
        let scheme = url.scheme?.lowercased()
        return scheme == "http" || scheme == "https"
    }
}
