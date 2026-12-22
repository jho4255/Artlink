import Capacitor
import UIKit
import WebKit

/**
 * 앱 안의 플러그인(ArtLinkShell)은 npm 이 아니라 여기서 등록한다 — 안드로이드 MainActivity.registerPlugin 의 짝.
 */
class ShellViewController: CAPBridgeViewController {
    // 시작 화면은 앱이 직접 그린다(아래 LaunchOverlayView) — Capacitor 의 시작 화면은 끈다(launchShowDuration 0 이면 띄우지 않는다).
    // 그건 3초 뒤(또는 웹이 뜨자마자) 사라져 사이트가 그려질 때까지 빈 흰 화면이 남았고, 이 뷰(안전 영역 안)에 붙어 로고가 상태표시줄 높이만큼 내려앉았다.
    // 설정 파일(capacitor.config.ts)은 안드로이드와 같이 쓰므로 여기서만 바꾼다.
    override func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = super.instanceDescriptor()
        var plugins = descriptor.pluginConfigurations as? [String: Any] ?? [:]
        var splash = plugins["SplashScreen"] as? [String: Any] ?? [:]
        splash["launchShowDuration"] = 0
        plugins["SplashScreen"] = splash
        descriptor.pluginConfigurations = plugins
        // 손가락으로 벌려 확대·축소(2026-12-23 사용자 결정 "확대 켜줘") — 포트폴리오 PDF·작품 사진을 키워 본다. Capacitor 기본은 꺼짐
        descriptor.zoomingEnabled = true
        return descriptor
    }

    // 입력 칸을 누르면 화면이 확대된 채 돌아오지 않던 것(2026-12-23 실기기) — iOS 는 글자가 16px 보다 작은 칸에 커서가 가면 저절로 확대한다
    // (사이트 입력 칸은 대부분 14px). 뷰포트에 maximum-scale=1 을 얹으면 그 자동 확대가 없어지고, `ignoresViewportScaleLimits` 로
    // 손가락 확대(위 `zoomingEnabled`)는 막히지 않는다(사파리와 같은 조합).
    // 처음엔 손가락 확대가 꺼져 있어(Capacitor 기본) 자동 확대가 한 번 걸리면 되돌릴 방법이 없었다.
    // ⚠️ 웹(index.html)의 뷰포트를 고치지 말 것 — 안드로이드 앱·브라우저에서는 maximum-scale 이 손가락 확대까지 막는다.
    override func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let configuration = super.webViewConfiguration(for: instanceConfiguration)
        configuration.ignoresViewportScaleLimits = true
        let js = """
        (function(){
          var m = document.querySelector('meta[name="viewport"]');
          if (!m) { m = document.createElement('meta'); m.name = 'viewport'; m.content = 'width=device-width, initial-scale=1'; (document.head || document.documentElement).appendChild(m); }
          if (!/maximum-scale/.test(m.content)) m.content += ', maximum-scale=1';
        })();
        """
        configuration.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        return configuration
    }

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

        // 시작 화면 — 화면 전체(안전 영역 밖까지)를 덮어 LaunchScreen.storyboard 와 같은 자리에 로고가 온다
        let overlay = LaunchOverlayView(frame: view.bounds)
        overlay.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(overlay)
        if let webView = shell.webView { overlay.watch(webView) } else { overlay.dismiss() }
    }

    // 흰 바탕 위라 어두운 글자(시계·배터리)
    override var preferredStatusBarStyle: UIStatusBarStyle { .darkContent }
}

/**
 * 시작 화면(2026-12-23) — 로고는 LaunchScreen.storyboard 와 **같은 그림·같은 자리**(iOS 가 그리는 정지 화면에서 끊김 없이 이어진다),
 * 그 아래 가는 진행 줄, 사이트가 **실제로 그려진 뒤에** 부드럽게 걷힌다.
 *
 * 예전(Capacitor 시작 화면): 로고가 3초 뒤 사라지고, 사이트가 그려질 때까지 빈 흰 화면이 이어졌다(느린 망에서 몇 초).
 *  - 걷는 때: 웹 화면에 내용이 그려졌을 때(#root 에 높이가 생김 · 오류 화면이면 본문이 있음)를 0.12초마다 묻는다. 웹 쪽 코드는 그대로다.
 *    ⚠️ 못 그려도 갇히지 않게 `maxWait` 뒤에는 무조건 걷는다.
 *  - 진행 줄: 금방 뜨면(0.5초 안) 아예 안 보인다. 페이지 받기 진행률(estimatedProgress)을 따라가되 뒤로 가지 않고, 끝은 걷힐 때 채운다.
 *  - '동작 줄이기'를 켠 기기는 로고를 키우지 않고 흐려지기만 한다.
 */
final class LaunchOverlayView: UIView {
    private static let maxWait: TimeInterval = 10
    private static let ink = UIColor(red: 0x11 / 255, green: 0x18 / 255, blue: 0x27 / 255, alpha: 1)

    private let logo = UIImageView(image: UIImage(named: "Splash"))
    private let track = UIView()
    private let bar = UIView()
    private var barWidth: NSLayoutConstraint!
    private var progress: CGFloat = 0
    private var observation: NSKeyValueObservation?
    private var poll: Timer?
    private var done = false
    private weak var webView: WKWebView?

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .white
        isUserInteractionEnabled = true   // 걷히기 전에는 아래 웹 화면이 눌리지 않게

        // LaunchScreen.storyboard 와 같은 배치: 화면 전체 · scaleAspectFill
        logo.contentMode = .scaleAspectFill
        logo.clipsToBounds = true
        logo.frame = bounds
        logo.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        addSubview(logo)

        track.backgroundColor = Self.ink.withAlphaComponent(0.08)
        track.layer.cornerRadius = 1
        track.clipsToBounds = true
        track.alpha = 0
        track.translatesAutoresizingMaskIntoConstraints = false
        addSubview(track)
        bar.backgroundColor = Self.ink
        bar.translatesAutoresizingMaskIntoConstraints = false
        track.addSubview(bar)
        barWidth = bar.widthAnchor.constraint(equalToConstant: 0)
        NSLayoutConstraint.activate([
            track.centerXAnchor.constraint(equalTo: centerXAnchor),
            track.widthAnchor.constraint(equalToConstant: Self.trackWidth),
            track.heightAnchor.constraint(equalToConstant: 2),
            bar.leadingAnchor.constraint(equalTo: track.leadingAnchor),
            bar.topAnchor.constraint(equalTo: track.topAnchor),
            bar.bottomAnchor.constraint(equalTo: track.bottomAnchor),
            barWidth
        ])
        trackTop = track.topAnchor.constraint(equalTo: centerYAnchor)
        trackTop.isActive = true
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    private static let trackWidth: CGFloat = 112
    private var trackTop: NSLayoutConstraint!

    override func layoutSubviews() {
        super.layoutSubviews()
        // 로고 글자는 그림(정사각) 높이의 약 15.5% 를 차지하고, 그림은 화면의 긴 변에 맞춰 커진다 — 글자 아래 28pt 에 진행 줄
        let side = max(bounds.width, bounds.height)
        trackTop.constant = side * 0.0775 + 28
    }

    /// 웹 화면을 지켜보다가 내용이 그려지면 걷는다
    func watch(_ webView: WKWebView) {
        self.webView = webView
        observation = webView.observe(\.estimatedProgress, options: [.initial, .new]) { [weak self] view, _ in
            DispatchQueue.main.async { self?.advance(to: CGFloat(view.estimatedProgress) * 0.9) }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
            guard let self, !self.done else { return }
            UIView.animate(withDuration: 0.25) { self.track.alpha = 1 }
        }
        poll = Timer.scheduledTimer(withTimeInterval: 0.12, repeats: true) { [weak self] _ in self?.check() }
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.maxWait) { [weak self] in self?.dismiss() }
    }

    private static let paintedJS = """
    (function(){
      if (location.protocol === 'about:') return false;
      var r = document.getElementById('root');
      if (r) return r.childElementCount > 0 && r.getBoundingClientRect().height > 120;
      return document.readyState === 'complete' && !!document.body && document.body.childElementCount > 0;
    })()
    """

    private func check() {
        guard !done, let webView else { return }
        webView.evaluateJavaScript(Self.paintedJS) { [weak self] result, _ in
            if (result as? Bool) == true { self?.dismiss() }
        }
    }

    private func advance(to value: CGFloat) {
        guard !done, value > progress else { return }
        progress = value
        barWidth.constant = Self.trackWidth * value
        UIView.animate(withDuration: 0.35, delay: 0, options: [.curveEaseOut, .beginFromCurrentState]) { self.track.layoutIfNeeded() }
    }

    /// 걷기 — 진행 줄을 끝까지 채우고, 로고가 살짝 다가오며 흐려진다
    func dismiss() {
        guard !done else { return }
        done = true
        poll?.invalidate(); poll = nil
        observation = nil
        barWidth.constant = Self.trackWidth
        let still = UIAccessibility.isReduceMotionEnabled
        UIView.animate(withDuration: 0.18, delay: 0, options: [.curveEaseOut, .beginFromCurrentState], animations: {
            self.track.layoutIfNeeded()
        }, completion: { _ in
            UIView.animate(withDuration: 0.32, delay: 0.04, options: [.curveEaseInOut], animations: {
                self.alpha = 0
                if !still { self.logo.transform = CGAffineTransform(scaleX: 1.04, y: 1.04) }
            }, completion: { _ in self.removeFromSuperview() })
        })
    }
}
