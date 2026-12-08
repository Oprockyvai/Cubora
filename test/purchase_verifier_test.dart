import 'package:cubora/core/billing_policy.dart';
import 'package:cubora/core/purchase_verifier.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const gems = VerificationRequest(
    productId: BillingCatalog.gemsSmall,
    purchaseToken: 'tok1',
    orderId: 'GPA.1',
  );
  const vip = VerificationRequest(
    productId: BillingCatalog.vipMonthly,
    purchaseToken: 'tok2',
    orderId: 'GPA.2',
  );

  group('BackendVerifier.parseEndpoint', () {
    test('accepts only https URLs', () {
      expect(BackendVerifier.parseEndpoint('https://api.example.com/verify'), isNotNull);
      expect(BackendVerifier.parseEndpoint('http://api.example.com/verify'), isNull);
      expect(BackendVerifier.parseEndpoint('ftp://x.com'), isNull);
      expect(BackendVerifier.parseEndpoint(''), isNull);
      expect(BackendVerifier.parseEndpoint('not a url'), isNull);
    });
  });

  group('BackendVerifier.parseResponse', () {
    test('verifies a matching consumable', () {
      final r = BackendVerifier.parseResponse(
        '{"verified":true,"productId":"blockclash_gems_small","orderId":"GPA.1"}',
        gems,
      );
      expect(r.outcome, VerifyOutcome.verified);
      expect(r.purchase!.productId, BillingCatalog.gemsSmall);
      expect(r.purchase!.key, grantKey('GPA.1', 'tok1'));
      expect(r.purchase!.active, isTrue);
    });

    test('rejects unverified, wrong product and malformed shapes', () {
      expect(BackendVerifier.parseResponse('{"verified":false}', gems).outcome, VerifyOutcome.rejected);
      expect(BackendVerifier.parseResponse('{"productId":"blockclash_gems_small"}', gems).outcome,
          VerifyOutcome.rejected);
      expect(
        BackendVerifier.parseResponse(
          '{"verified":true,"productId":"blockclash_gems_large"}',
          gems,
        ).outcome,
        VerifyOutcome.rejected,
        reason: 'a different product than the one bought',
      );
      expect(BackendVerifier.parseResponse('[]', gems).outcome, VerifyOutcome.rejected);
      expect(BackendVerifier.parseResponse('"yes"', gems).outcome, VerifyOutcome.rejected);
    });

    test('unparseable body is unavailable (retry later), not a grant', () {
      expect(BackendVerifier.parseResponse('<html>502</html>', gems).outcome, VerifyOutcome.unavailable);
      expect(BackendVerifier.parseResponse('', gems).purchase, isNull);
    });

    test('subscriptions need an integer expiry; inactive is reported', () {
      expect(
        BackendVerifier.parseResponse('{"verified":true,"productId":"blockclash_vip_monthly"}', vip).outcome,
        VerifyOutcome.rejected,
      );
      final ok = BackendVerifier.parseResponse(
        '{"verified":true,"productId":"blockclash_vip_monthly","expiresAtMs":1790000000000}',
        vip,
      );
      expect(ok.outcome, VerifyOutcome.verified);
      expect(ok.purchase!.expiresAtMs, 1790000000000);
      final lapsed = BackendVerifier.parseResponse(
        '{"verified":true,"productId":"blockclash_vip_monthly","expiresAtMs":1,"active":false}',
        vip,
      );
      expect(lapsed.purchase!.active, isFalse);
    });
  });

  group('adapters', () {
    test('DevTestVerifier accepts known products and gives subscriptions an expiry', () async {
      const v = DevTestVerifier();
      expect(v.mode, 'test');
      final a = await v.verify(gems);
      expect(a.outcome, VerifyOutcome.verified);
      expect(a.purchase!.expiresAtMs, isNull);
      final b = await v.verify(vip);
      expect(b.purchase!.expiresAtMs, isNotNull);
      final c = await v.verify(const VerificationRequest(productId: 'other', purchaseToken: 't'));
      expect(c.outcome, VerifyOutcome.rejected);
    });

    test('UnconfiguredVerifier never grants and disables the shop', () async {
      const v = UnconfiguredVerifier();
      expect(v.grantsEnabled, isFalse);
      expect(v.mode, 'unconfigured');
      expect((await v.verify(gems)).outcome, VerifyOutcome.rejected);
    });
  });
}
