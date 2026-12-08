import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:in_app_purchase/in_app_purchase.dart';
import 'package:in_app_purchase_android/in_app_purchase_android.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

import 'billing_policy.dart';
import 'purchase_verifier.dart';

/// Google Play Billing for the game.
///
/// Flow for a purchase:
///   1. the page asks (`b:buy:<id>`), Play shows its own purchase sheet;
///   2. the purchase arrives on `purchaseStream`; [PurchaseVerifier] decides if it is real;
///   3. verified Remove Ads / VIP update [entitlements] (held and persisted HERE, not in the page);
///   4. verified currency packs are handed to the page (`__cuboraGrant`); only after the page
///      confirms it saved the grant (`b:ack:<key>`) is the purchase consumed. A crash in between
///      means Google redelivers the purchase and the page ignores the duplicate key;
///   5. anything not verified is never granted and never completed.
///
/// NOT compiled or run in the authoring environment (no Flutter SDK there): the plugin calls
/// follow the documented `in_app_purchase` API and must be checked with `flutter analyze` and a
/// real Play test purchase. The pure rules live in billing_policy.dart / purchase_verifier.dart.
class BillingService {
  BillingService._();

  static final BillingService instance = BillingService._();

  static const String _prefsKey = 'cubora.billing.entitlements.v1';
  static const String _verifyUrl = String.fromEnvironment('BILLING_VERIFY_URL');
  static const String _packageName = 'cubora.blockclash.game';

  final InAppPurchase _iap = InAppPurchase.instance;
  late final PurchaseVerifier _verifier = _createVerifier();

  StreamSubscription<List<PurchaseDetails>>? _sub;
  SharedPreferences? _prefs;
  Timer? _reconcileTimer;
  bool _started = false;
  bool _storeReady = false;
  bool _restoreOk = false;
  String? _busyId;
  String? _message;
  List<ProductDetails> _products = const [];
  final Set<String> _ownedSeen = <String>{};

  /// Verified currency packs waiting for the page's `b:ack:<key>`.
  final Map<String, PurchaseDetails> _awaitingAck = <String, PurchaseDetails>{};

  EntitlementState entitlements = EntitlementState.empty;

  /// Set by the game screen: runs JavaScript inside the page.
  void Function(String js)? runJs;

  bool get interstitialsSuppressed => entitlements.interstitialsSuppressed(DateTime.now());

  /// `--dart-define=BILLING_VERIFY_URL=https://...` selects the production verifier. Without it,
  /// release builds sell nothing; debug/profile builds use the (insecure) test adapter.
  static PurchaseVerifier _createVerifier() {
    final endpoint = BackendVerifier.parseEndpoint(_verifyUrl);
    if (endpoint != null) return BackendVerifier(endpoint);
    return kReleaseMode ? const UnconfiguredVerifier() : const DevTestVerifier();
  }

  Future<void> start() async {
    if (_started) return;
    _started = true;
    try {
      _prefs = await SharedPreferences.getInstance();
      final raw = _prefs?.getString(_prefsKey);
      if (raw != null) entitlements = EntitlementState.fromJson(jsonDecode(raw));
    } on Object {
      entitlements = EntitlementState.empty;
    }
    pushState();
    if (!_verifier.grantsEnabled) return; // nothing is sold without a verifier
    try {
      _storeReady = await _iap.isAvailable();
    } on Object {
      _storeReady = false;
    }
    if (!_storeReady) {
      _message = 'Google Play is not available on this device.';
      pushState();
      return;
    }
    _sub = _iap.purchaseStream.listen(
      (purchases) => unawaited(_onPurchases(purchases)),
      onError: (Object _) {
        _busyId = null;
        _message = 'The store reported a problem. Please try again.';
        pushState();
      },
    );
    await _refreshProducts();
    await restore();
  }

  Future<void> dispose() async {
    _reconcileTimer?.cancel();
    await _sub?.cancel();
    _sub = null;
  }

  Future<void> _refreshProducts() async {
    try {
      final response = await _iap.queryProductDetails(BillingCatalog.ids);
      final byId = <String, ProductDetails>{};
      // A subscription can come back once per offer: keep the first of each id.
      for (final p in response.productDetails) {
        byId.putIfAbsent(p.id, () => p);
      }
      _products = byId.values.toList();
      if (response.error != null) {
        _message = 'Could not load the store. Please try again later.';
      }
    } on Object {
      _message = 'Could not load the store. Please try again later.';
    }
    pushState();
  }

  Future<void> buy(String productId) async {
    final meta = BillingCatalog.byId(productId);
    if (meta == null || !_verifier.grantsEnabled || !_storeReady || _busyId != null) return;
    ProductDetails? product;
    for (final p in _products) {
      if (p.id == productId) product = p;
    }
    if (product == null) {
      _message = 'This item is not available right now.';
      pushState();
      return;
    }
    _busyId = productId;
    _message = null;
    pushState();
    try {
      final param = PurchaseParam(productDetails: product);
      final started = meta.kind == ProductKind.consumable
          ? await _iap.buyConsumable(purchaseParam: param, autoConsume: false)
          : await _iap.buyNonConsumable(purchaseParam: param);
      if (!started) {
        _busyId = null;
        pushState();
      }
    } on Object {
      _busyId = null;
      _message = 'Could not start the purchase.';
      pushState();
    }
  }

  /// Re-queries what this Google account owns; owned items arrive on the purchase stream.
  Future<void> restore() async {
    if (!_storeReady || !_verifier.grantsEnabled) {
      pushState();
      return;
    }
    _ownedSeen.clear();
    _restoreOk = false;
    try {
      await _iap.restorePurchases();
      _restoreOk = true;
    } on Object {
      _message = 'Could not reach Google Play. Please try again.';
      pushState();
      return;
    }
    _scheduleReconcile();
  }

  Future<void> manageSubscription() async {
    final uri = Uri.https('play.google.com', '/store/account/subscriptions', {
      'package': _packageName,
    });
    try {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    } on Object {
      // No browser/Play Store available: nothing to do.
    }
  }

  /// The page confirmed it saved the grant: now the purchase may be consumed.
  Future<void> onAck(String key) async {
    final purchase = _awaitingAck.remove(key);
    if (purchase == null) return;
    try {
      if (defaultTargetPlatform == TargetPlatform.android && purchase is GooglePlayPurchaseDetails) {
        final addition = _iap.getPlatformAddition<InAppPurchaseAndroidPlatformAddition>();
        await addition.consumePurchase(purchase);
      }
    } on Object {
      // If consuming fails Google redelivers the purchase; the page ignores the duplicate key.
    }
    await _complete(purchase);
  }

  Future<void> _onPurchases(List<PurchaseDetails> purchases) async {
    for (final p in purchases) {
      await _handle(p);
    }
  }

  Future<void> _handle(PurchaseDetails p) async {
    switch (p.status) {
      case PurchaseStatus.pending:
        _message = 'Payment pending. You will get your item once it clears.';
        pushState();
      case PurchaseStatus.canceled:
        _busyId = null;
        _message = null;
        pushState();
        await _complete(p);
      case PurchaseStatus.error:
        _busyId = null;
        _message = 'The purchase did not go through. You were not charged.';
        pushState();
        await _complete(p);
      case PurchaseStatus.purchased:
      case PurchaseStatus.restored:
        await _verifyAndDeliver(p);
    }
  }

  Future<void> _verifyAndDeliver(PurchaseDetails p) async {
    final product = BillingCatalog.byId(p.productID);
    if (product == null) return; // not one of ours
    _ownedSeen.add(p.productID);
    _scheduleReconcile();

    final result = await _verifier.verify(
      VerificationRequest(
        productId: p.productID,
        purchaseToken: p.verificationData.serverVerificationData,
        orderId: p.purchaseID,
        packageName: _packageName,
      ),
    );
    switch (result.outcome) {
      case VerifyOutcome.unavailable:
        _busyId = null;
        _message = 'Could not confirm the purchase yet. It will be retried automatically.';
        pushState();
        return; // not completed: Google redelivers it
      case VerifyOutcome.rejected:
        _busyId = null;
        _message = 'This purchase could not be verified, so nothing was added.';
        pushState();
        return;
      case VerifyOutcome.verified:
        break;
    }

    final verified = result.purchase!;
    entitlements = entitlements.apply(verified);
    await _persist();
    if (_busyId == p.productID) _busyId = null;
    _message = null;

    if (product.kind == ProductKind.consumable) {
      _awaitingAck[verified.key] = p; // consumed only after the page saved the grant
    } else {
      await _complete(p); // acknowledge Remove Ads / VIP
    }
    pushState();
    _runJs('window.__cuboraGrant && window.__cuboraGrant(${jsonEncode({
          'key': verified.key,
          'productId': p.productID,
        })})');
  }

  Future<void> _complete(PurchaseDetails p) async {
    try {
      if (p.pendingCompletePurchase) await _iap.completePurchase(p);
    } on Object {
      // Google redelivers purchases that were not completed.
    }
  }

  /// A few quiet seconds after the last restored purchase: an owned set that no longer contains
  /// Remove Ads (refunded) revokes it. Never runs when the store was unreachable.
  void _scheduleReconcile() {
    _reconcileTimer?.cancel();
    _reconcileTimer = Timer(const Duration(seconds: 6), () {
      if (!_restoreOk) return;
      _restoreOk = false;
      final next = entitlements.reconcile(_ownedSeen, storeReachable: true);
      if (next.adsRemoved != entitlements.adsRemoved) {
        entitlements = next;
        unawaited(_persist());
      }
      pushState();
    });
  }

  Future<void> _persist() async {
    try {
      await _prefs?.setString(_prefsKey, jsonEncode(entitlements.toJson()));
    } on Object {
      // Entitlements are re-derived from Google on the next restore.
    }
  }

  Map<String, Object?> _stateJson() => {
        'mode': _verifier.mode,
        'storeReady': _storeReady && _verifier.grantsEnabled,
        'listings': [
          for (final p in _products)
            {'id': p.id, 'title': p.title, 'price': p.price, 'currency': p.currencyCode},
        ],
        'adsRemoved': entitlements.adsRemoved,
        'vipUntil': entitlements.vipUntilMs,
        'busyId': _busyId,
        'message': _message,
      };

  /// Sends the current store + entitlement state to the page.
  void pushState() => _runJs('window.__cuboraBilling && window.__cuboraBilling(${jsonEncode(_stateJson())})');

  void _runJs(String js) => runJs?.call(js);
}
