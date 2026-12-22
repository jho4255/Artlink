import Capacitor
import UIKit

/**
 * 앱 안의 플러그인(ArtLinkShell)은 npm 이 아니라 여기서 등록한다 — 안드로이드 MainActivity.registerPlugin 의 짝.
 */
class ShellViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ArtLinkShellPlugin())
        // 아이폰에는 뒤로가기 버튼이 없다 — 화면 왼쪽 끝에서 미는 동작으로 이전 화면(사파리와 같다). 안드로이드 뒤로가기 버튼의 짝
        webView?.allowsBackForwardNavigationGestures = true
    }
}

/**
 * 화면의 뿌리 — 웹 화면(ShellViewController)을 **안전 영역 안에만** 놓는다(상태표시줄 아래 ~ 홈 막대 위). Main.storyboard 와 SceneDelegate 가 이 클래스를 쓴다.
 *
 * Capacitor 는 WKWebView 를 화면 전체에 깔아서, 그대로면 사이트 상단바(로고·알림 벨)가 시계·다이내믹 아일랜드 밑에 깔린다
 * (2026-11-12 시뮬레이터 실측). 웹에서 env(safe-area-inset-top) 로 풀려면 상단바와 그 아래 붙는(sticky top-16) 탭 줄들을 전부 고쳐야 하고
 * 그 변경이 브라우저 사용자에게도 간다 — 그래서 웹은 그대로 두고 앱이 자리를 비운다(안드로이드도 상태표시줄 자리는 앱이 흰색으로 둔다).
 * 가로로 돌렸을 때의 좌우(노치)도 같이 비운다.
 * 아래도 비운다 — 사이트는 viewport-fit=cover 가 아니라 env(safe-area-inset-bottom) 가 0 이다. 전체에 깔면 하단 탭바 글자가
 * 홈 막대에 겹친다(같은 날 실측). 비운 자리는 탭바와 같은 흰색이라 이어져 보인다.
 */
class ShellContainerViewController: UIViewController {
    private let shell = ShellViewController()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .white   // 상태표시줄·홈 막대 자리 — 사이트 상단바·하단 탭바와 같은 흰색
        addChild(shell)
        let web: UIView = shell.view
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: safe.topAnchor),
            web.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: safe.bottomAnchor)
        ])
        shell.didMove(toParent: self)
    }

    // 흰 바탕 위라 어두운 글자(시계·배터리)
    override var preferredStatusBarStyle: UIStatusBarStyle { .darkContent }
}
