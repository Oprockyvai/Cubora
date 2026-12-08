import React from 'react';
import { POWER_UP_DEFS, POWER_UP_ORDER } from '../data/constants';
import { PowerUpId, PowerUpInventory } from '../types/game';
import { AD_GEMS_REWARD, adGemsLeftToday, useAdState } from '../utils/adsBridge';
import { isPowerUpUnlocked } from '../utils/powerUpManager';
import { powerUpRefillPrice } from '../data/economy';
import { GemIcon, GoldCoinIcon, LockIcon, PowerUpIcon } from './Icons';
import { WalletPill } from './WalletPill';

interface PowerUpModalProps {
  open: boolean;
  inventory: PowerUpInventory;
  gems: number;
  gold: number;
  playerLevel: number;
  onRefill: (id: PowerUpId) => void;
  onWatchAdForGems: () => void;
  onClose: () => void;
  onInteract: () => void;
}

export const PowerUpModal: React.FC<PowerUpModalProps> = ({
  open,
  inventory,
  gems,
  gold,
  playerLevel,
  onRefill,
  onWatchAdForGems,
  onClose,
  onInteract,
}) => {
  const adState = useAdState();
  if (!open) return null;
  const showAdButton = adState.rewarded && adGemsLeftToday() > 0;

  return (
    <div
      className="over on"
      id="powerUpModal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="puModalTitle"
    >
      <div className="card pu-modal-card">
        <div className="pu-modal-head">
          <div>
            <h2 id="puModalTitle">Power-Up Inventory</h2>
            <p className="pu-modal-sub">
              Optional tactical tools · Stored on this device
            </p>
          </div>
          <WalletPill gold={gold} gems={gems} />
        </div>

        <div className="pu-inv-list">
          {POWER_UP_ORDER.map((id) => {
            const def = POWER_UP_DEFS[id];
            const count = Math.max(0, inventory[id] || 0);
            const unlocked = isPowerUpUnlocked(id, playerLevel);
            const isFull = count >= def.maxQty;
            const price = powerUpRefillPrice(id);
            const canAfford = gold >= price.amount;

            return (
              <div
                key={id}
                className={`pu-inv-row${!unlocked ? ' locked' : ''}`}
                style={{ ['--pu-acc' as string]: def.accent }}
              >
                <span className="pu-inv-ic">
                  <PowerUpIcon id={id} />
                </span>
                <div className="pu-inv-info">
                  <div className="pu-inv-title">
                    <strong>{def.name}</strong>
                    <span className="pu-inv-stock">
                      {count}/{def.maxQty}
                    </span>
                  </div>
                  <small>{def.desc}</small>
                </div>

                {!unlocked ? (
                  <span className="pu-inv-lock">
                    <LockIcon />
                    Lv.{def.unlockLevel}
                  </span>
                ) : isFull ? (
                  <span className="pu-inv-full">Full</span>
                ) : (
                  <button
                    type="button"
                    className={`btn btn-sm pu-refill-btn${!canAfford ? ' dim' : ''}`}
                    onClick={() => {
                      onInteract();
                      onRefill(id);
                    }}
                  >
                    +1 · {price.amount}
                    <GoldCoinIcon />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {showAdButton && (
          <button
            type="button"
            className="btn btn-sm"
            id="puWatchAd"
            onClick={() => {
              onInteract();
              onWatchAdForGems();
            }}
          >
            Watch Ad · +{AD_GEMS_REWARD}
            <GemIcon />
          </button>
        )}

        <button
          type="button"
          className="btn2 show btn-outline"
          id="puModalClose"
          onClick={() => {
            onInteract();
            onClose();
          }}
        >
          Close
        </button>
      </div>
    </div>
  );
};
