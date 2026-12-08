/// Pure (platform-free) billing rules, kept separate from the Play Billing plugin so they can
/// be unit tested without a device.
///
/// Money rules enforced here:
///  * a product is only known if it is in [BillingCatalog];
///  * every purchase maps to a stable, idempotent grant key ([grantKey]);
///  * ads suppression comes from [EntitlementState], never from the web page.
library;

enum ProductKind { consumable, nonConsumable, subscription }

class BillingProduct {
  const BillingProduct(this.id, this.kind);

  final String id;
  final ProductKind kind;
}

/// Product IDs (naming convention: `blockclash_<what>_<size/period>`).
/// Amounts, prices and benefits are NOT defined here: prices come from Google Play at runtime,
/// and what a product grants lives in the web game's `src/data/products.ts`.
abstract final class BillingCatalog {
  static const String goldSmall = 'blockclash_gold_small';
  static const String gemsSmall = 'blockclash_gems_small';
  static const String gemsMedium = 'blockclash_gems_medium';
  static const String gemsLarge = 'blockclash_gems_large';
  static const String removeAds = 'blockclash_remove_ads';
  static const String vipMonthly = 'blockclash_vip_monthly';
  static const String vipYearly = 'blockclash_vip_yearly';

  static const List<BillingProduct> all = [
    BillingProduct(goldSmall, ProductKind.consumable),
    BillingProduct(gemsSmall, ProductKind.consumable),
    BillingProduct(gemsMedium, ProductKind.consumable),
    BillingProduct(gemsLarge, ProductKind.consumable),
    BillingProduct(removeAds, ProductKind.nonConsumable),
    BillingProduct(vipMonthly, ProductKind.subscription),
    BillingProduct(vipYearly, ProductKind.subscription),
  ];

  static final Set<String> ids = {for (final p in all) p.id};

  static BillingProduct? byId(String id) {
    for (final p in all) {
      if (p.id == id) return p;
    }
    return null;
  }

  static bool isVip(String id) => id == vipMonthly || id == vipYearly;
}

/// A request from the game page through the `CuboraBridge` JS channel.
///
///  * `b:query`        - page asks for the current store/entitlement state
///  * `b:buy:<id>`     - start a purchase (id must be in [BillingCatalog])
///  * `b:restore`      - re-query purchases owned on this Google account
///  * `b:manage`       - open Google Play subscription management
///  * `b:ack:<key>`    - page confirms it applied a grant (see [grantKey])
sealed class BillingMessage {
  const BillingMessage();

  static final RegExp _key = RegExp(r'^[A-Za-z0-9]{1,40}$');

  /// Returns `null` for anything that is not a well-formed billing message.
  static BillingMessage? parse(String raw) {
    if (!raw.startsWith('b:')) return null;
    final parts = raw.substring(2).split(':');
    switch (parts.first) {
      case 'query':
        return parts.length == 1 ? const BillingQuery() : null;
      case 'restore':
        return parts.length == 1 ? const BillingRestore() : null;
      case 'manage':
        return parts.length == 1 ? const BillingManage() : null;
      case 'buy':
        if (parts.length == 2 && BillingCatalog.byId(parts[1]) != null) {
          return BillingBuy(parts[1]);
        }
        return null;
      case 'ack':
        if (parts.length == 2 && _key.hasMatch(parts[1])) {
          return BillingAck(parts[1]);
        }
        return null;
      default:
        return null;
    }
  }
}

final class BillingQuery extends BillingMessage {
  const BillingQuery();
}

final class BillingRestore extends BillingMessage {
  const BillingRestore();
}

final class BillingManage extends BillingMessage {
  const BillingManage();
}

final class BillingBuy extends BillingMessage {
  const BillingBuy(this.productId);
  final String productId;
}

final class BillingAck extends BillingMessage {
  const BillingAck(this.key);
  final String key;
}

/// Stable, idempotent identity of one purchase: the same order/token always gives the same key,
/// so a redelivered purchase can never be granted twice. Two 32-bit FNV-1a hashes (letters and
/// digits only, 17 characters) so it is safe to echo into JavaScript.
String grantKey(String? orderId, String purchaseToken) {
  final source = (orderId != null && orderId.isNotEmpty) ? 'o:$orderId' : 't:$purchaseToken';
  final bytes = source.codeUnits;
  var h1 = 0x811c9dc5;
  var h2 = 0x9747b28c;
  for (final b in bytes) {
    h1 = ((h1 ^ (b & 0xff)) * 0x01000193) & 0xffffffff;
    h2 = ((h2 ^ ((b >> 8) & 0xff) ^ (b & 0xff)) * 0x01000193) & 0xffffffff;
  }
  String hex(int v) => v.toRadixString(16).padLeft(8, '0');
  return 'p${hex(h1)}${hex(h2)}';
}

/// The result of verifying a purchase (by a backend, or by the test adapter).
class VerifiedPurchase {
  const VerifiedPurchase({
    required this.productId,
    required this.key,
    this.expiresAtMs,
    this.active = true,
  });

  final String productId;
  final String key;

  /// Subscriptions only: when the paid period ends (epoch ms).
  final int? expiresAtMs;

  /// `false` for refunded / revoked / expired purchases.
  final bool active;
}

/// What the player is entitled to. Held natively and persisted by the billing service; the web
/// page only displays it. Currency packs are not entitlements: they are granted once per [grantKey].
class EntitlementState {
  const EntitlementState({this.adsRemoved = false, this.vipUntilMs = 0});

  static const EntitlementState empty = EntitlementState();

  final bool adsRemoved;
  final int vipUntilMs;

  bool vipActive(DateTime now) => vipUntilMs > now.millisecondsSinceEpoch;

  /// Interstitials are skipped with Remove Ads or an active VIP. Rewarded ads stay available
  /// (they are optional and always user-initiated).
  bool interstitialsSuppressed(DateTime now) => adsRemoved || vipActive(now);

  EntitlementState apply(VerifiedPurchase p) {
    if (p.productId == BillingCatalog.removeAds) {
      return EntitlementState(adsRemoved: p.active, vipUntilMs: vipUntilMs);
    }
    if (BillingCatalog.isVip(p.productId)) {
      final exp = p.expiresAtMs ?? 0;
      final next = p.active ? (exp > vipUntilMs ? exp : vipUntilMs) : exp;
      return EntitlementState(adsRemoved: adsRemoved, vipUntilMs: next < 0 ? 0 : next);
    }
    return this;
  }

  /// After a successful restore, Remove Ads that Google no longer lists as owned (refunded) is
  /// revoked. Does nothing when the store was unreachable, so being offline never removes a purchase.
  EntitlementState reconcile(Set<String> ownedProductIds, {required bool storeReachable}) {
    if (!storeReachable) return this;
    if (adsRemoved && !ownedProductIds.contains(BillingCatalog.removeAds)) {
      return EntitlementState(adsRemoved: false, vipUntilMs: vipUntilMs);
    }
    return this;
  }

  Map<String, Object?> toJson() => {'adsRemoved': adsRemoved, 'vipUntilMs': vipUntilMs};

  /// Tolerates missing/corrupt data by returning [empty].
  static EntitlementState fromJson(Object? json) {
    if (json is! Map) return empty;
    final ads = json['adsRemoved'];
    final vip = json['vipUntilMs'];
    return EntitlementState(
      adsRemoved: ads == true,
      vipUntilMs: vip is int && vip > 0 ? vip : 0,
    );
  }
}
