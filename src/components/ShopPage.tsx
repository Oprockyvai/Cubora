import React from 'react';
import {
  REMOVE_ADS_NOTE,
  STORE_PRODUCTS,
  VIP_BENEFITS,
  type StoreProductDef,
} from '../data/products';
import type { SaveState } from '../types/game';
import {
  buyProduct,
  canSell,
  listingFor,
  manageSubscription,
  restorePurchases,
  useBilling,
  vipActive,
} from '../utils/billingBridge';
import { describePurchaseState } from '../utils/purchases';
import { getTodayKey } from '../utils/storage';
import { GemIcon, GoldCoinIcon } from './Icons';

interface ShopPageProps {
  cb: SaveState;
  onClaimVip: () => void;
}

const group = (g: StoreProductDef['group']) => STORE_PRODUCTS.filter((p) => p.group === g);

/**
 * Shop. Every price shown here is the localized string Google Play returned; with no store
 * answer a card shows "Unavailable" instead of any number. Nothing in the game requires a purchase.
 */
const ShopPage: React.FC<ShopPageProps> = ({ cb, onClaimVip }) => {
  const billing = useBilling();
  const sellable = canSell(billing);
  const busy = billing.busyId !== null;
  const vipOn = vipActive(billing);
  const vipClaimedToday = cb.vipClaimDay === getTodayKey();

  const banner = (() => {
    if (billing.mode === 'none') {
      return 'The store is part of the Android app. Gold and Gems you earn by playing work everywhere.';
    }
    if (billing.mode === 'unconfigured') {
      return 'Purchases are not available in this build yet. Everything else works as normal.';
    }
    if (!billing.storeReady) {
      return 'Connecting to Google Play. Purchases need an internet connection; the game does not.';
    }
    return null;
  })();

  const buyButton = (p: StoreProductDef, label?: string) => {
    const listing = listingFor(billing, p.id);
    const disabled = !sellable || !listing || busy;
    return (
      <button
        type="button"
        className="btn shop-btn"
        disabled={disabled}
        onClick={() => buyProduct(p.id)}
      >
        {billing.busyId === p.id ? 'Processing…' : listing ? `${label ?? ''}${listing.price}` : 'Unavailable'}
      </button>
    );
  };

  const packCard = (p: StoreProductDef) => (
    <div className="pc shop-card" key={p.id}>
      <div className="shop-ic">{p.group === 'gold' ? <GoldCoinIcon /> : <GemIcon />}</div>
      <div className="shop-txt">
        <strong>{p.title}</strong>
        <small>{p.blurb}</small>
      </div>
      {buyButton(p)}
    </div>
  );

  const removeAds = STORE_PRODUCTS.find((p) => p.id === 'blockclash_remove_ads');

  return (
    <div className="shop">
      {billing.mode === 'test' && (
        <div className="shop-banner test" role="status">
          TEST STORE: no real money is charged and nothing here is a real purchase.
        </div>
      )}
      {banner && (
        <div className="shop-banner" role="status">
          {banner}
        </div>
      )}
      {billing.message && billing.mode !== 'none' && (
        <div className="shop-banner msg" role="status">
          {billing.message}
        </div>
      )}

      <div className="sec">Gold</div>
      {group('gold').map(packCard)}
      <p className="shop-note">You earn Gold by playing. Buying it is optional and never required to progress.</p>

      <div className="sec">Gems</div>
      {group('gems').map(packCard)}
      <p className="shop-note">Gems buy premium cosmetics only. They are never needed to pass a level.</p>

      {removeAds && (
        <>
          <div className="sec">Remove Ads</div>
          <div className="pc shop-card">
            <div className="shop-txt">
              <strong>{removeAds.title}</strong>
              <small>{removeAds.blurb}</small>
            </div>
            {billing.adsRemoved ? (
              <span className="shop-active">Active</span>
            ) : (
              buyButton(removeAds)
            )}
          </div>
          <p className="shop-note">{REMOVE_ADS_NOTE}</p>
        </>
      )}

      <div className="sec">VIP</div>
      <div className="pc shop-vip">
        <strong>Block Clash VIP</strong>
        <ul className="shop-benefits">
          {VIP_BENEFITS.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
        {vipOn ? (
          <>
            <div className="shop-active vip">
              VIP active until {new Date(billing.vipUntil).toLocaleDateString()}
            </div>
            <button
              type="button"
              className="btn shop-btn"
              disabled={vipClaimedToday}
              onClick={onClaimVip}
            >
              {vipClaimedToday ? 'Today’s Gold claimed' : 'Claim today’s Gold'}
            </button>
          </>
        ) : (
          <div className="shop-plans">
            {group('vip').map((p) => (
              <div className="shop-plan" key={p.id}>
                <span>{p.title}</span>
                {buyButton(p)}
                <small>per {p.period}</small>
              </div>
            ))}
          </div>
        )}
        <p className="shop-note">
          VIP is a subscription. It renews automatically every month or year at the price shown
          above until you cancel. Cancel any time in Google Play (Payments and subscriptions); you
          keep VIP until the end of the period you paid for. There is no free trial. VIP never
          locks core gameplay.
        </p>
        <button
          type="button"
          className="btn2 show btn-inline shop-link"
          disabled={billing.mode === 'none'}
          onClick={() => manageSubscription()}
        >
          Manage subscription
        </button>
      </div>

      <div className="sec">Purchases</div>
      <div className="pc shop-restore">
        <small>Bought something on another phone or reinstalled? Restore it here.</small>
        <button
          type="button"
          className="btn2 show btn-inline"
          disabled={billing.mode === 'none' || busy}
          onClick={() => restorePurchases()}
        >
          Restore purchases
        </button>
      </div>
      {cb.purchases.length === 0 ? (
        <div className="pc emp-sm">
          <span>No purchases yet.</span>
        </div>
      ) : (
        <div className="pc lbl shop-hist">
          {[...cb.purchases].reverse().map((r) => {
            const def = STORE_PRODUCTS.find((p) => p.id === r.productId);
            return (
              <div className="lr" key={r.key}>
                <div>
                  <strong>{def?.title ?? 'Purchase'}</strong>
                  <small>{new Date(r.t).toLocaleDateString()}</small>
                </div>
                <span className={`ls shop-state ${r.state}`}>{describePurchaseState(r.state)}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ShopPage;
