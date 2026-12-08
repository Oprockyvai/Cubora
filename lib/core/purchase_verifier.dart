/// Purchase verification. Keeps the question "is this purchase real?" separate from the UI and
/// from the Play Billing plugin.
///
///  * [BackendVerifier]      - production: asks YOUR backend, which checks the purchase token
///                             with the Google Play Developer API (credentials stay on the server).
///  * [DevTestVerifier]      - development/testing only. Accepts any purchase of a known product.
///                             It is NOT secure and is never used in release builds.
///  * [UnconfiguredVerifier] - release build without a backend: nothing paid is granted.
library;

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'billing_policy.dart';

class VerificationRequest {
  const VerificationRequest({
    required this.productId,
    required this.purchaseToken,
    this.orderId,
    this.packageName = 'cubora.blockclash.game',
  });

  final String productId;
  final String purchaseToken;
  final String? orderId;
  final String packageName;

  Map<String, Object?> toJson() => {
        'productId': productId,
        'purchaseToken': purchaseToken,
        'orderId': orderId,
        'packageName': packageName,
        'kind': BillingCatalog.byId(productId)?.kind.name,
      };
}

enum VerifyOutcome {
  /// Genuine: grant it.
  verified,

  /// Fake, wrong product or explicitly refused: do not grant.
  rejected,

  /// Could not decide (offline, server error): do not grant yet, keep the purchase pending
  /// so it is retried on the next launch.
  unavailable,
}

class VerificationResult {
  const VerificationResult.verified(VerifiedPurchase this.purchase) : outcome = VerifyOutcome.verified;
  const VerificationResult.rejected()
      : outcome = VerifyOutcome.rejected,
        purchase = null;
  const VerificationResult.unavailable()
      : outcome = VerifyOutcome.unavailable,
        purchase = null;

  final VerifyOutcome outcome;
  final VerifiedPurchase? purchase;
}

abstract class PurchaseVerifier {
  const PurchaseVerifier();

  /// `production`, `test` or `unconfigured` (shown to the game so it can label the shop).
  String get mode;

  /// `false` means the shop must not sell anything.
  bool get grantsEnabled;

  Future<VerificationResult> verify(VerificationRequest request);
}

class DevTestVerifier extends PurchaseVerifier {
  const DevTestVerifier({this.subscriptionDays = 31});

  final int subscriptionDays;

  @override
  String get mode => 'test';

  @override
  bool get grantsEnabled => true;

  @override
  Future<VerificationResult> verify(VerificationRequest request) async {
    final product = BillingCatalog.byId(request.productId);
    if (product == null) return const VerificationResult.rejected();
    final expires = product.kind == ProductKind.subscription
        ? DateTime.now().add(Duration(days: subscriptionDays)).millisecondsSinceEpoch
        : null;
    return VerificationResult.verified(
      VerifiedPurchase(
        productId: product.id,
        key: grantKey(request.orderId, request.purchaseToken),
        expiresAtMs: expires,
      ),
    );
  }
}

class UnconfiguredVerifier extends PurchaseVerifier {
  const UnconfiguredVerifier();

  @override
  String get mode => 'unconfigured';

  @override
  bool get grantsEnabled => false;

  @override
  Future<VerificationResult> verify(VerificationRequest request) async =>
      const VerificationResult.rejected();
}

/// Production verifier.
///
/// Contract (see PLAY_BILLING_SETUP.md): `POST <endpoint>` with the JSON from
/// [VerificationRequest.toJson]; the backend validates `purchaseToken` with the Google Play
/// Developer API and answers `200` with
/// `{"verified": true, "productId": "...", "orderId": "...", "active": true, "expiresAtMs": 1790000000000}`
/// (`expiresAtMs` for subscriptions). Any other answer is not a grant.
class BackendVerifier extends PurchaseVerifier {
  BackendVerifier(this.endpoint, {this.timeout = const Duration(seconds: 15)});

  final Uri endpoint;
  final Duration timeout;

  /// Only HTTPS endpoints are accepted; anything else returns `null`.
  static Uri? parseEndpoint(String raw) {
    final uri = Uri.tryParse(raw.trim());
    if (uri == null || uri.scheme != 'https' || uri.host.isEmpty) return null;
    return uri;
  }

  @override
  String get mode => 'production';

  @override
  bool get grantsEnabled => true;

  @override
  Future<VerificationResult> verify(VerificationRequest request) async {
    final client = HttpClient()..connectionTimeout = timeout;
    try {
      final req = await client.postUrl(endpoint).timeout(timeout);
      req.headers.contentType = ContentType.json;
      req.add(utf8.encode(jsonEncode(request.toJson())));
      final res = await req.close().timeout(timeout);
      final body = await res.transform(utf8.decoder).join().timeout(timeout);
      if (res.statusCode >= 500) return const VerificationResult.unavailable();
      if (res.statusCode != 200) return const VerificationResult.rejected();
      return parseResponse(body, request);
    } on Object {
      return const VerificationResult.unavailable();
    } finally {
      client.close(force: true);
    }
  }

  /// Turns the backend's JSON into a decision. Strict: the answer must name the same product.
  static VerificationResult parseResponse(String body, VerificationRequest request) {
    final Object? decoded;
    try {
      decoded = jsonDecode(body);
    } on FormatException {
      return const VerificationResult.unavailable();
    }
    if (decoded is! Map) return const VerificationResult.rejected();
    if (decoded['verified'] != true) return const VerificationResult.rejected();
    if (decoded['productId'] != request.productId) return const VerificationResult.rejected();
    final product = BillingCatalog.byId(request.productId);
    if (product == null) return const VerificationResult.rejected();
    final orderId = decoded['orderId'];
    final expires = decoded['expiresAtMs'];
    if (product.kind == ProductKind.subscription && expires is! int) {
      return const VerificationResult.rejected();
    }
    return VerificationResult.verified(
      VerifiedPurchase(
        productId: product.id,
        key: grantKey(orderId is String ? orderId : request.orderId, request.purchaseToken),
        expiresAtMs: expires is int ? expires : null,
        active: decoded['active'] != false,
      ),
    );
  }
}
