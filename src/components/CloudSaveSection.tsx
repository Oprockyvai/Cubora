import { useCallback, useEffect, useRef, useState } from 'react';
import { TickIcon } from './Icons';
import { CLAIM_WINDOW_NOTE, QUARK_CODE_LENGTH, cleanQuarkCode, describeHold } from '../utils/quarkCode';
import {
  CloudError,
  CloudSummary,
  connectWithRecoveryCode,
  createCloudAccount,
  deleteCloudData,
  disconnectCloud,
  connectQuark,
  fetchQuarkCampaign,
  keepThisDevice,
  refreshQuark,
  summarizeLocal,
  syncNow,
  applyCloudCopy,
  useCloudStatus,
} from '../utils/cloudSync';

interface Props {
  onInteract: () => void;
}

const ERRORS: Record<string, string> = {
  offline: 'No internet connection. Your game still works offline.',
  invalid_code: 'That recovery code was not found. Check it and try again.',
  rate_limited: 'Too many attempts. Please try again in a few minutes.',
  unauthorized: 'This device was signed out of the cloud save.',
  conflict: 'Cloud and this device have different progress. Choose which to keep.',
  server: 'Cloud save is unavailable right now. Please try again later.',
  quark_invalid_code: 'That code is wrong, already used, or older than 15 minutes. Get a new code in the QUARK app.',
  quark_player_already_linked: 'This game account is already linked to a QUARK account.',
  quark_user_already_linked: 'Your QUARK account is already linked to another game account.',
  quark_no_active_campaign: 'There is no active QUARK campaign for this game right now.',
  quark_blocked: 'QUARK blocked this link. Please contact QUARK support.',
  quark_link_revoked: 'This link was revoked in QUARK. Get a new code to link again.',
  quark_unreachable: 'Could not reach QUARK right now. Please try again later.',
  quark_unavailable: 'QUARK rewards are not available right now.',
  quark_error: 'QUARK could not confirm the link. Please try again later.',
};

function describe(s: CloudSummary | null): string {
  if (!s) return 'Cloud copy';
  return `Lv.${s.playerLevel} · Map level ${s.level} · ${s.gems} gems`;
}

function ago(ts: number): string {
  if (!ts) return 'Not synced yet';
  const sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (sec < 60) return 'Synced just now';
  if (sec < 3600) return `Synced ${Math.floor(sec / 60)} min ago`;
  if (sec < 86400) return `Synced ${Math.floor(sec / 3600)} h ago`;
  return `Synced ${Math.floor(sec / 86400)} d ago`;
}

/** Two-tap confirmation without relying on window.confirm (unreliable inside WebViews). */
function useArmed(): [string | null, (id: string) => boolean] {
  const [armed, setArmed] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    []
  );
  const press = useCallback(
    (id: string): boolean => {
      if (armed === id) {
        setArmed(null);
        return true;
      }
      setArmed(id);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setArmed(null), 4000);
      return false;
    },
    [armed]
  );
  return [armed, press];
}

export default function CloudSaveSection({ onInteract }: Props) {
  const st = useCloudStatus();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [code, setCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [freshCode, setFreshCode] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [armed, press] = useArmed();
  const [qCode, setQCode] = useState('');
  const [holdHours, setHoldHours] = useState<number | null>(null);

  useEffect(() => {
    void refreshQuark();
  }, [st.connected]);

  // The real waiting period comes from the active QUARK campaign. Any failure leaves it null and
  // the text below is shown without a number.
  useEffect(() => {
    if (!st.connected || !st.quarkEnabled) {
      setHoldHours(null);
      return;
    }
    let alive = true;
    void fetchQuarkCampaign().then((c) => {
      if (alive) setHoldHours(c ? c.holdHours : null);
    });
    return () => {
      alive = false;
    };
  }, [st.connected, st.quarkEnabled, st.quarkLinked]);

  if (!st.enabled) return null;

  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    onInteract();
    setBusy(true);
    setMessage('');
    try {
      await task();
    } catch (err) {
      setMessage(ERRORS[err instanceof CloudError ? err.code : 'server'] ?? ERRORS.server);
    } finally {
      setBusy(false);
    }
  };

  const onCreate = () =>
    run(async () => {
      await createCloudAccount();
      setShowCode(true);
      setFreshCode(true);
    });

  const onRestore = () =>
    run(async () => {
      const outcome = await connectWithRecoveryCode(code);
      setCode('');
      setRestoring(false);
      if (outcome === 'uploaded') setMessage('Connected. Your progress was saved to the cloud.');
    });

  const onSync = () =>
    run(async () => {
      const done = await syncNow();
      setMessage(done ? 'Progress saved to the cloud.' : 'Nothing to save yet — play a game first.');
    });

  const onQuark = () =>
    run(async () => {
      await connectQuark(qCode);
      setQCode('');
      setMessage('QUARK connected. Your level progress will now count toward rewards.');
    });

  const local = summarizeLocal();

  return (
    <>
      <div className="sec">Cloud save (optional)</div>
      <div className="pc" id="cloudSave">
        {!st.connected && (
          <>
            <div className="rw">
              <div>
                <b>Back up your progress</b>
                <small>Play on a new phone without losing anything. No email or password.</small>
              </div>
              <button
                type="button"
                className="btn2 show btn-inline"
                id="cloudCreate"
                disabled={busy}
                onClick={onCreate}
              >
                {busy && !restoring ? 'Working…' : 'Set up'}
              </button>
            </div>
            <div className="rw cloud-col">
              <div>
                <b>Already have a recovery code?</b>
                <small>Restore your progress on this device</small>
              </div>
              {!restoring && (
                <button
                  type="button"
                  className="btn2 show btn-inline"
                  id="cloudHaveCode"
                  onClick={() => {
                    onInteract();
                    setRestoring(true);
                  }}
                >
                  Restore
                </button>
              )}
              {restoring && (
                <div className="cloud-form">
                  <input
                    className="cloud-in"
                    id="cloudCode"
                    value={code}
                    placeholder="XXXX-XXXX-XXXX-XXXX"
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={24}
                    onChange={(e) => setCode(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn2 show btn-inline"
                    id="cloudRestore"
                    disabled={busy || code.replace(/[^A-Za-z0-9]/g, '').length < 16}
                    onClick={onRestore}
                  >
                    {busy ? 'Working…' : 'Restore'}
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {st.connected && st.conflict && (
          <div className="cloud-choice" id="cloudConflict">
            <b>
              {st.conflict === 'local-reset'
                ? 'This device was reset'
                : 'Cloud and this device differ'}
            </b>
            <small>
              Auto-sync is paused so nothing is overwritten by accident. Pick the progress to keep.
            </small>
            <button
              type="button"
              className="btn2 show btn-outline"
              id="cloudUseCloud"
              disabled={busy}
              onClick={() => run(() => applyCloudCopy())}
            >
              Use cloud progress
              <small>{describe(st.remoteSummary)}</small>
            </button>
            <button
              type="button"
              className={`btn2 show btn-outline${st.conflict === 'local-reset' ? ' danger' : ''}`}
              id="cloudKeepDevice"
              disabled={busy}
              onClick={() => {
                if (!press('keep')) return;
                void run(() => keepThisDevice());
              }}
            >
              {armed === 'keep' ? 'Tap again to overwrite the cloud' : 'Keep this device’s progress'}
              <small>{describe(local)}</small>
            </button>
          </div>
        )}

        {st.connected && !st.conflict && (
          <>
            <div className="rw">
              <div>
                <b>Cloud save is on</b>
                <small>{ago(st.lastSyncAt)} · saves automatically</small>
              </div>
              <button type="button" className="btn2 show btn-inline" id="cloudSync" disabled={busy} onClick={onSync}>
                {busy ? 'Saving…' : 'Sync now'}
              </button>
            </div>
            <div className="rw cloud-col">
              <div>
                <b>Recovery code</b>
                <small>Needed to restore on another phone. Keep it private.</small>
              </div>
              <button
                type="button"
                className="btn2 show btn-inline"
                id="cloudShowCode"
                onClick={() => {
                  onInteract();
                  setShowCode((v) => !v);
                  setFreshCode(false);
                }}
              >
                {showCode ? 'Hide' : 'Show'}
              </button>
            </div>
          </>
        )}

        {st.connected && showCode && st.recoveryCode && (
          <div className="cloud-code" id="cloudCodeBox">
            <code>{st.recoveryCode}</code>
            <small>
              {freshCode
                ? 'Write this down now. Without it your cloud save cannot be restored on a new phone.'
                : 'Anyone with this code can load your progress.'}
            </small>
          </div>
        )}

        {st.connected && (
          <>
            <div className="rw">
              <div>
                <b>Sign out of cloud save</b>
                <small>Keeps your cloud copy; use the code to come back</small>
              </div>
              <button
                type="button"
                className="btn2 show btn-inline"
                id="cloudDisconnect"
                onClick={() => {
                  onInteract();
                  if (!press('disc')) return;
                  disconnectCloud();
                  setShowCode(false);
                  setMessage('');
                }}
              >
                {armed === 'disc' ? 'Tap to confirm' : 'Sign out'}
              </button>
            </div>
            <div className="rw">
              <div>
                <b>Delete cloud data</b>
                <small>Permanently removes the account and cloud copy</small>
              </div>
              <button
                type="button"
                className="btn2 show btn-inline danger"
                id="cloudDelete"
                disabled={busy}
                onClick={() => {
                  onInteract();
                  if (!press('del')) return;
                  void run(async () => {
                    await deleteCloudData();
                    setShowCode(false);
                    setMessage('Cloud data deleted. Your game on this device is untouched.');
                  });
                }}
              >
                {armed === 'del' ? 'Tap to confirm' : 'Delete'}
              </button>
            </div>
          </>
        )}
      </div>
      {st.quarkEnabled && (
        <>
          <div className="sec">QUARK Network</div>
          <div className="pc" id="quarkCard">
            {!st.connected && (
              <div className="rw">
                <div>
                  <b>Earn rewards with QUARK</b>
                  <small>Turn on Cloud save above first, then link your QUARK account here.</small>
                </div>
              </div>
            )}
            {st.connected && st.conflict && (
              <div className="rw">
                <div>
                  <b>Resolve the cloud save choice first</b>
                  <small>Then you can link QUARK.</small>
                </div>
              </div>
            )}
            {st.connected && !st.conflict && st.quarkLinked && (
              <div className="rw">
                <div>
                  <b>
                    Connected to QUARK
                    <TickIcon className="ic-inline" />
                  </b>
                  <small>Your level progress is reported to your QUARK account.</small>
                </div>
              </div>
            )}
            {st.connected && !st.conflict && !st.quarkLinked && (
              <div className="rw cloud-col">
                <div>
                  <b>Connect QUARK</b>
                  <small>
                    Open the QUARK app &gt; Campaigns &gt; Games &gt; Get link code, type the code here.
                    Rewards go to your QUARK account.
                  </small>
                </div>
                <div className="cloud-form">
                  <input
                    className="cloud-in"
                    id="quarkCode"
                    value={qCode}
                    placeholder="8-character code"
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(e) => setQCode(cleanQuarkCode(e.target.value))}
                  />
                  <button
                    type="button"
                    className="btn2 show btn-inline"
                    id="quarkConnect"
                    disabled={busy || qCode.length !== QUARK_CODE_LENGTH}
                    onClick={onQuark}
                  >
                    {busy ? 'Working…' : 'Connect'}
                  </button>
                </div>
              </div>
            )}
          </div>
          <p className="fine">
            {describeHold(holdHours)} {CLAIM_WINDOW_NOTE} Only an anonymous player ID and your level are sent
            to QUARK Network.
          </p>
        </>
      )}
      {message && (
        <p className="fine cloud-msg" role="status" id="cloudMsg">
          {message}
        </p>
      )}
    </>
  );
}
