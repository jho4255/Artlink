/**
 * Android App Links 검증 파일 (2026-11-09, CLAUDE.md 규칙 79) — /.well-known/assetlinks.json
 */
import { describe, it, expect, afterEach } from 'vitest';
import { request } from './helpers';
import { parseCertFingerprints, assetLinksJson, ANDROID_PACKAGE, parseTeamIds, appleAppSiteAssociationJson, IOS_BUNDLE_ID, APP_LINK_PATHS } from '../lib/assetLinks';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const FP1 = 'AB'.repeat(32);
const FP1_COLON = FP1.match(/.{2}/g)!.join(':');
const FP2_COLON = '0F:'.repeat(31) + '0F';

afterEach(() => { process.env.ANDROID_CERT_SHA256 = ''; process.env.APPLE_TEAM_ID = ''; });

describe('GET /.well-known/assetlinks.json', () => {
  it('지문을 안 넣었으면 404 — 엉터리 파일을 내보내면 검증이 실패로 굳는다', async () => {
    const res = await request.get('/.well-known/assetlinks.json');
    expect(res.status).toBe(404);
  });

  it('★ 넣었으면 JSON — 패키지·관계·정리된 지문(대문자·콜론), 틀린 항목은 버린다', async () => {
    process.env.ANDROID_CERT_SHA256 = `${FP1.toLowerCase()}, ${FP2_COLON} ,not-a-fingerprint`;
    const res = await request.get('/.well-known/assetlinks.json');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: [FP1_COLON, FP2_COLON] },
      },
    ]);
  });
});

describe('parseCertFingerprints · assetLinksJson', () => {
  it('중복·빈 값·길이가 틀린 값을 거른다', () => {
    expect(parseCertFingerprints(`${FP1},${FP1_COLON},`)).toEqual([FP1_COLON]);
    expect(parseCertFingerprints('AB:CD')).toEqual([]);
    expect(parseCertFingerprints(undefined)).toEqual([]);
    expect(assetLinksJson('')).toBeNull();
  });

  it('★ 패키지 이름이 앱(mobile/)과 같다 — 다르면 검증이 조용히 실패한다', () => {
    const gradle = readFileSync(join(__dirname, '../../../mobile/android/app/build.gradle'), 'utf8');
    expect(gradle).toContain(`applicationId "${ANDROID_PACKAGE}"`);
  });
});

describe('GET /.well-known/apple-app-site-association (iOS 유니버설 링크 · 비밀번호 자동 채우기, 규칙 100)', () => {
  it('팀 ID 를 안 넣었으면 404 — SPA 폴백(HTML)이 나가면 안 된다', async () => {
    const res = await request.get('/.well-known/apple-app-site-association');
    expect(res.status).toBe(404);
  });

  it('★ 넣었으면 JSON(확장자가 없어도) — 팀ID.번들ID 와 열어 줄 경로', async () => {
    process.env.APPLE_TEAM_ID = 'abcde12345, bad id ,ABCDE12345';
    const res = await request.get('/.well-known/apple-app-site-association');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({
      webcredentials: { apps: [`ABCDE12345.${IOS_BUNDLE_ID}`] },
      applinks: { details: [{ appIDs: [`ABCDE12345.${IOS_BUNDLE_ID}`], components: APP_LINK_PATHS.map((p) => ({ '/': p })) }] },
    });
  });

  it('형식이 틀린 팀 ID 는 버린다', () => {
    expect(parseTeamIds('short,TOOLONG123456,AB-DE12345')).toEqual([]);
    expect(appleAppSiteAssociationJson('')).toBeNull();
  });

  it('★ 번들 ID 가 앱(mobile/ios)과 같고, 경로가 안드로이드 매니페스트와 같은 목록이다 — 로그인·파일 경로는 없다', () => {
    const pbx = readFileSync(join(__dirname, '../../../mobile/ios/App/App.xcodeproj/project.pbxproj'), 'utf8');
    expect(pbx).toContain(`PRODUCT_BUNDLE_IDENTIFIER = ${IOS_BUNDLE_ID};`);
    const ent = readFileSync(join(__dirname, '../../../mobile/ios/App/App/App.entitlements'), 'utf8');
    expect(ent).toContain('<string>applinks:artlink.cc</string>');
    // 비밀번호 자동 채우기 — 앱 권한과 서버 AASA 의 webcredentials 가 짝이어야 한다(한쪽만이면 iOS 가 인정하지 않는다)
    expect(ent).toContain('<string>webcredentials:artlink.cc</string>');
    const manifest = readFileSync(join(__dirname, '../../../mobile/android/app/src/main/AndroidManifest.xml'), 'utf8');
    const android = [
      ...[...manifest.matchAll(/android:path="([^"]+)"/g)].map((x) => x[1]),
      ...[...manifest.matchAll(/android:pathPrefix="([^"]+)"/g)].map((x) => `${x[1]}*`),
    ];
    expect([...APP_LINK_PATHS].sort()).toEqual(android.sort());
    for (const p of APP_LINK_PATHS) expect(p).not.toMatch(/^\/(auth|login|signup|uploads|api|terms|artlook)/);
  });
});
