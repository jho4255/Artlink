/**
 * Android App Links 검증 파일 (2026-11-09, CLAUDE.md 규칙 79).
 *
 * 안드로이드는 앱(mobile/ — 매니페스트의 autoVerify intent-filter)을 설치할 때 https://artlink.cc/.well-known/assetlinks.json 을 받아
 * 이 사이트가 그 앱을 인정하는지 본다. 인정되면 카카오톡 등에서 누른 artlink.cc 링크가 앱으로 열린다.
 *
 * `ANDROID_CERT_SHA256` = 쉼표로 구분한 **서명 인증서 SHA-256 지문**(AA:BB:…). 디버그 키 · Play 앱 서명 키.
 * ⚠️ Play 앱 서명을 쓰면 넣을 값은 업로드 키가 아니라 **Play 콘솔의 '앱 서명 키' 지문**이다(사용자 폰의 앱은 구글이 다시 서명한다).
 * 값이 없거나 형식이 틀리면 null → 404. 엉터리 파일을 내보내면 그 설치에서 검증이 '실패'로 굳어 링크가 계속 브라우저로 간다.
 */
export const ANDROID_PACKAGE = 'cc.artlink.app';

const HEX64 = /^[0-9A-F]{64}$/;

/** 'aa:bb:…' · 'AABB…' 둘 다 받아 'AA:BB:…' 로. 형식이 틀린 항목은 버린다 */
export function parseCertFingerprints(raw: string | undefined | null): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const hex = part.trim().replace(/:/g, '').toUpperCase();
    if (!HEX64.test(hex)) continue;
    const fp = hex.match(/.{2}/g)!.join(':');
    if (!out.includes(fp)) out.push(fp);
  }
  return out;
}

export function assetLinksJson(raw: string | undefined | null = process.env.ANDROID_CERT_SHA256) {
  const fingerprints = parseCertFingerprints(raw);
  if (!fingerprints.length) return null;
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: fingerprints },
    },
  ];
}

// ─── iOS 유니버설 링크 (2026-11-12, 규칙 100) ───

/**
 * iOS 는 앱(mobile/ios — App.entitlements 의 applinks:artlink.cc)을 설치할 때 https://artlink.cc/.well-known/apple-app-site-association 을
 * 받아(애플 CDN 을 거친다 — 바꾸면 반영에 하루쯤 걸릴 수 있다) 이 사이트가 그 앱을 인정하는지, **어느 경로를** 앱으로 열지 본다.
 *
 * `APPLE_TEAM_ID` = 애플 개발자 팀 ID(영문 대문자·숫자 10자, 쉼표로 여럿). 없거나 형식이 틀리면 null → 404.
 * ⚠️ 경로는 안드로이드 매니페스트의 intent-filter 와 **같은 목록**이어야 한다(frontend native.test.ts 가 대조) — '내용' 화면만.
 *    /auth·/login·/signup(브라우저에서 하던 카카오 로그인의 콜백이 앱으로 넘어가 끊긴다)·파일 주소를 넣지 말 것.
 */
export const IOS_BUNDLE_ID = 'cc.artlink.app';
export const APP_LINK_PATHS = ['/', '/@*', '/portfolio/*', '/artists*', '/galleries*', '/exhibitions*', '/shows*', '/community*', '/join/*'];

const TEAM_ID = /^[A-Z0-9]{10}$/;

export function parseTeamIds(raw: string | undefined | null): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const id = part.trim().toUpperCase();
    if (TEAM_ID.test(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

export function appleAppSiteAssociationJson(raw: string | undefined | null = process.env.APPLE_TEAM_ID) {
  const teams = parseTeamIds(raw);
  if (!teams.length) return null;
  return {
    // 비밀번호 자동 채우기(iCloud 키체인) — 앱의 이메일 로그인 칸에 artlink.cc 로 저장된 비밀번호를 Face ID 확인 뒤 채운다.
    // App.entitlements 의 webcredentials:artlink.cc 와 짝이다(한쪽만 있으면 iOS 가 연결을 인정하지 않는다).
    webcredentials: { apps: teams.map((t) => `${t}.${IOS_BUNDLE_ID}`) },
    applinks: {
      details: [
        { appIDs: teams.map((t) => `${t}.${IOS_BUNDLE_ID}`), components: APP_LINK_PATHS.map((path) => ({ '/': path })) },
      ],
    },
  };
}
