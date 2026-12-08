import React from 'react';
import { GemIcon, GoldCoinIcon } from './Icons';

/** 12,450 -> "12.5K", 1,200,000 -> "1.2M"; below 10,000 the full number is shown. */
export function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1).replace(/\.0$/, '')}K`;
  return n.toLocaleString('en-US');
}

/** Compact two-row balance: Gold (common) on top, Gems (premium) below. */
export const WalletPill: React.FC<{
  gold: number;
  gems: number;
  id?: string;
  /** When given the pill becomes a button (opens the Shop). */
  onOpenShop?: () => void;
}> = ({ gold, gems, id, onOpenShop }) => {
  const rows = (
    <>
      <span className="wrow">
        <GoldCoinIcon />
        <b>{formatCompact(gold)}</b>
      </span>
      <span className="wrow">
        <GemIcon />
        <b>{formatCompact(gems)}</b>
      </span>
    </>
  );
  if (onOpenShop) {
    return (
      <button
        type="button"
        className="gem wallet wallet-btn"
        id={id}
        title="Open the shop"
        aria-label={`${gold} Gold, ${gems} Gems. Open the shop`}
        onClick={onOpenShop}
      >
        {rows}
      </button>
    );
  }
  return (
    <div
      className="gem wallet"
      id={id}
      role="group"
      title="Gold and Gems"
      aria-label={`${gold} Gold, ${gems} Gems`}
    >
      {rows}
    </div>
  );
};
