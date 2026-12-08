import 'package:cubora/core/billing_policy.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('BillingCatalog', () {
    test('ids are unique, prefixed and complete', () {
      expect(BillingCatalog.ids.length, BillingCatalog.all.length);
      for (final p in BillingCatalog.all) {
        expect(p.id.startsWith('blockclash_'), isTrue);
      }
      expect(BillingCatalog.byId('blockclash_remove_ads')?.kind, ProductKind.nonConsumable);
      expect(BillingCatalog.byId('blockclash_vip_yearly')?.kind, ProductKind.subscription);
      expect(BillingCatalog.byId('blockclash_gems_large')?.kind, ProductKind.consumable);
      expect(BillingCatalog.byId('nope'), isNull);
    });
  });

  group('BillingMessage.parse', () {
    test('parses valid messages', () {
      expect(BillingMessage.parse('b:query'), isA<BillingQuery>());
      expect(BillingMessage.parse('b:restore'), isA<BillingRestore>());
      expect(BillingMessage.parse('b:manage'), isA<BillingManage>());
      final buy = BillingMessage.parse('b:buy:blockclash_gems_small');
      expect(buy, isA<BillingBuy>());
      expect((buy! as BillingBuy).productId, 'blockclash_gems_small');
      final ack = BillingMessage.parse('b:ack:pab12cd34ef56ab78');
      expect(ack, isA<BillingAck>());
      expect((ack! as BillingAck).key, 'pab12cd34ef56ab78');
    });

    test('rejects malformed, unknown and unsafe messages', () {
      expect(BillingMessage.parse('ad:query'), isNull);
      expect(BillingMessage.parse('h:20'), isNull);
      expect(BillingMessage.parse('b:'), isNull);
      expect(BillingMessage.parse('b:buy'), isNull);
      expect(BillingMessage.parse('b:buy:'), isNull);
      expect(BillingMessage.parse('b:buy:not_a_product'), isNull);
      expect(BillingMessage.parse('b:buy:blockclash_gems_small:x'), isNull);
      expect(BillingMessage.parse('b:query:x'), isNull);
      expect(BillingMessage.parse('b:ack:'), isNull);
      expect(BillingMessage.parse('b:ack:a"b'), isNull);
      expect(BillingMessage.parse('b:ack:a;alert(1)'), isNull);
      expect(BillingMessage.parse('b:ack:${'a' * 41}'), isNull);
      expect(BillingMessage.parse('b:unknown'), isNull);
    });
  });

  group('grantKey', () {
    test('is stable, letters-and-digits only and distinguishes purchases', () {
      final a = grantKey('GPA.1111-2222-3333-44444', 'tokenA');
      expect(a, grantKey('GPA.1111-2222-3333-44444', 'tokenA'));
      expect(a, grantKey('GPA.1111-2222-3333-44444', 'differentToken'),
          reason: 'the order id wins when present');
      expect(a == grantKey('GPA.9999-2222-3333-44444', 'tokenA'), isFalse);
      expect(RegExp(r'^p[0-9a-f]{16}$').hasMatch(a), isTrue);
      expect(grantKey(null, 'tokenA'), grantKey('', 'tokenA'));
      expect(grantKey(null, 'tokenA') == grantKey(null, 'tokenB'), isFalse);
      expect(grantKey(null, 'tokenA') == a, isFalse);
    });
  });

  group('EntitlementState', () {
    final now = DateTime(2026, 12, 6, 12);
    final future = now.add(const Duration(days: 30)).millisecondsSinceEpoch;
    final past = now.subtract(const Duration(days: 1)).millisecondsSinceEpoch;

    test('starts empty: nothing suppressed', () {
      expect(EntitlementState.empty.adsRemoved, isFalse);
      expect(EntitlementState.empty.vipActive(now), isFalse);
      expect(EntitlementState.empty.interstitialsSuppressed(now), isFalse);
    });

    test('Remove Ads suppresses interstitials; refund turns it off', () {
      var e = EntitlementState.empty.apply(
        const VerifiedPurchase(productId: BillingCatalog.removeAds, key: 'k1'),
      );
      expect(e.adsRemoved, isTrue);
      expect(e.interstitialsSuppressed(now), isTrue);
      e = e.apply(
        const VerifiedPurchase(productId: BillingCatalog.removeAds, key: 'k1', active: false),
      );
      expect(e.adsRemoved, isFalse);
      expect(e.interstitialsSuppressed(now), isFalse);
    });

    test('VIP is active only until its expiry and also suppresses interstitials', () {
      var e = EntitlementState.empty.apply(
        VerifiedPurchase(productId: BillingCatalog.vipMonthly, key: 'k2', expiresAtMs: future),
      );
      expect(e.vipActive(now), isTrue);
      expect(e.interstitialsSuppressed(now), isTrue);
      expect(e.vipActive(now.add(const Duration(days: 31))), isFalse, reason: 'expired');
      // a later renewal extends, an older period never shortens
      e = e.apply(VerifiedPurchase(productId: BillingCatalog.vipYearly, key: 'k3', expiresAtMs: past));
      expect(e.vipUntilMs, future);
      // inactive (cancelled and lapsed) sets the expiry to what the backend reported
      e = e.apply(VerifiedPurchase(
        productId: BillingCatalog.vipMonthly,
        key: 'k2',
        expiresAtMs: past,
        active: false,
      ));
      expect(e.vipActive(now), isFalse);
    });

    test('currency packs never change entitlements', () {
      final e = EntitlementState.empty.apply(
        const VerifiedPurchase(productId: BillingCatalog.gemsLarge, key: 'k4'),
      );
      expect(e.adsRemoved, isFalse);
      expect(e.vipUntilMs, 0);
    });

    test('reconcile revokes Remove Ads only when the store was reachable', () {
      const owned = EntitlementState(adsRemoved: true);
      expect(owned.reconcile({}, storeReachable: false).adsRemoved, isTrue);
      expect(owned.reconcile({BillingCatalog.removeAds}, storeReachable: true).adsRemoved, isTrue);
      expect(owned.reconcile({}, storeReachable: true).adsRemoved, isFalse);
    });

    test('json round-trips and corrupt data falls back to empty', () {
      final e = EntitlementState(adsRemoved: true, vipUntilMs: future);
      final back = EntitlementState.fromJson(e.toJson());
      expect(back.adsRemoved, isTrue);
      expect(back.vipUntilMs, future);
      expect(EntitlementState.fromJson(null).adsRemoved, isFalse);
      expect(EntitlementState.fromJson('x').vipUntilMs, 0);
      expect(EntitlementState.fromJson({'adsRemoved': 'yes', 'vipUntilMs': -5}).adsRemoved, isFalse);
      expect(EntitlementState.fromJson({'vipUntilMs': -5}).vipUntilMs, 0);
    });
  });
}
