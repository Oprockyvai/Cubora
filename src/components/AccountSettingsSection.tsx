import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { LevelProgress, SaveState } from '../types/game';
import {
  CloudAccountBackup,
  fetchCloudAccountBackup,
  saveProgressToCloudAccount,
  syncUserAccountProfile,
} from '../utils/firebaseAccount';
import { GoogleIcon, TickIcon } from './Icons';

interface AccountSettingsSectionProps {
  cb: SaveState;
  prog: LevelProgress;
  classicBest: number;
  onRestoreBackup: (backup: CloudAccountBackup) => void;
  onInteract: () => void;
}

function formatSyncTime(tsMs: number): string {
  if (!tsMs) return 'Saved to your Google account';
  const sec = Math.max(0, Math.round((Date.now() - tsMs) / 1000));
  if (sec < 60) return 'Synced just now';
  if (sec < 3600) return `Synced ${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `Synced ${Math.floor(sec / 3600)}h ago`;
  return `Synced ${new Date(tsMs).toLocaleDateString()}`;
}

function getInitials(name: string | null | undefined, email: string | null | undefined): string {
  const src = (name || email || 'G').trim();
  return src.charAt(0).toUpperCase();
}

export const AccountSettingsSection: React.FC<AccountSettingsSectionProps> = ({
  cb,
  prog,
  classicBest,
  onRestoreBackup,
  onInteract,
}) => {
  const { user, authReady, signingIn, authError, signInWithGoogle, signOutGoogle, clearAuthError } =
    useAuth();
  const [syncBusy, setSyncBusy] = useState(false);
  const [backup, setBackup] = useState<CloudAccountBackup | null>(null);
  const [backupChecked, setBackupChecked] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError: boolean } | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [restoreArmed, setRestoreArmed] = useState(false);
  const armTimerRef = useRef<number | null>(null);

  const latestRef = useRef({ cb, prog, classicBest });
  latestRef.current = { cb, prog, classicBest };

  useEffect(() => {
    return () => {
      if (armTimerRef.current !== null) window.clearTimeout(armTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setImgFailed(false);
    setRestoreArmed(false);
    setStatusMsg(null);
    if (!authReady || !user) {
      setBackup(null);
      setBackupChecked(false);
      return;
    }

    let active = true;
    const { cb: curCb, prog: curProg, classicBest: curBest } = latestRef.current;

    void (async () => {
      try {
        await syncUserAccountProfile(user, curCb, curProg, curBest);
        const existingBackup = await fetchCloudAccountBackup(user.uid);
        if (active) {
          setBackup(existingBackup);
          setBackupChecked(true);
        }
      } catch {
        if (active) {
          setBackupChecked(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [authReady, user]);

  const handleSignIn = useCallback(async () => {
    onInteract();
    clearAuthError();
    setStatusMsg(null);
    const signedInUser = await signInWithGoogle();
    if (signedInUser) {
      setStatusMsg({
        text: `Signed in as ${signedInUser.email || signedInUser.displayName || 'Google user'}.`,
        isError: false,
      });
    }
  }, [clearAuthError, onInteract, signInWithGoogle]);

  const handleSignOut = useCallback(async () => {
    onInteract();
    setStatusMsg(null);
    setRestoreArmed(false);
    await signOutGoogle();
  }, [onInteract, signOutGoogle]);

  const handleSyncToCloud = useCallback(async () => {
    if (!user || syncBusy) return;
    onInteract();
    setSyncBusy(true);
    setStatusMsg(null);
    setRestoreArmed(false);
    try {
      const saved = await saveProgressToCloudAccount(user, cb, prog, classicBest);
      setBackup(saved);
      setBackupChecked(true);
      setStatusMsg({
        text: 'Progress saved to your Google account.',
        isError: false,
      });
    } catch {
      setStatusMsg({
        text: 'Could not save cloud backup right now. Please try again.',
        isError: true,
      });
    } finally {
      setSyncBusy(false);
    }
  }, [cb, classicBest, onInteract, prog, syncBusy, user]);

  const handleRestoreFromCloud = useCallback(() => {
    if (!backup || syncBusy) return;
    onInteract();
    if (!restoreArmed) {
      setRestoreArmed(true);
      if (armTimerRef.current !== null) window.clearTimeout(armTimerRef.current);
      armTimerRef.current = window.setTimeout(() => setRestoreArmed(false), 4000);
      return;
    }
    setRestoreArmed(false);
    onRestoreBackup(backup);
    setStatusMsg({
      text: 'Progress restored from your Google account.',
      isError: false,
    });
  }, [backup, onInteract, onRestoreBackup, restoreArmed, syncBusy]);

  const displayError = authError || (statusMsg?.isError ? statusMsg.text : '');
  const displayInfo = !displayError && statusMsg && !statusMsg.isError ? statusMsg.text : '';

  return (
    <>
      <div className="sec">Google Account</div>
      <div className="pc" id="googleAuthCard">
        {!authReady && (
          <div className="rw">
            <div>
              <b>Checking sign-in status...</b>
              <small>Connecting to your Google account</small>
            </div>
          </div>
        )}

        {authReady && !user && (
          <>
            <div className="rw">
              <div>
                <b>Sign in with Gmail</b>
                <small>Connect your Google account to save and restore progress across sessions</small>
              </div>
            </div>
            <button
              type="button"
              className="gauth-btn"
              id="googleSignInBtn"
              disabled={signingIn}
              onClick={() => void handleSignIn()}
            >
              <GoogleIcon />
              <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
            </button>
          </>
        )}

        {authReady && user && (
          <>
            <div className="gauth-row">
              {user.photoURL && !imgFailed ? (
                <img
                  className="gauth-avatar"
                  src={user.photoURL}
                  alt={user.displayName || 'Google avatar'}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                />
              ) : (
                <div className="gauth-avatar-fallback" aria-hidden="true">
                  {getInitials(user.displayName, user.email)}
                </div>
              )}
              <div className="gauth-meta">
                <b>
                  <span>{user.displayName || 'Google Player'}</span>
                  <span className="gauth-badge">
                    <TickIcon />
                    Gmail
                  </span>
                </b>
                <small id="googleUserEmail">{user.email}</small>
              </div>
              <button
                type="button"
                className="btn2 show btn-inline"
                id="googleSignOutBtn"
                disabled={syncBusy}
                onClick={() => void handleSignOut()}
              >
                Sign out
              </button>
            </div>

            <div className="gauth-row">
              <div className="gauth-meta">
                <b>Cloud Backup</b>
                <small>
                  {!backupChecked
                    ? 'Checking cloud backup...'
                    : backup
                    ? `${formatSyncTime(backup.updatedAtMs)} · Lv.${backup.playerLevel} · Stage ${backup.unlockedLevel} · ${backup.gems} gems`
                    : 'No cloud backup saved yet'}
                </small>
              </div>
              <div className="gauth-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  id="googleSyncBtn"
                  disabled={syncBusy}
                  onClick={() => void handleSyncToCloud()}
                >
                  {syncBusy ? 'Saving...' : 'Sync'}
                </button>
                {backup && (
                  <button
                    type="button"
                    className={`btn2 show btn-inline${restoreArmed ? ' danger' : ''}`}
                    id="googleRestoreBtn"
                    disabled={syncBusy}
                    onClick={handleRestoreFromCloud}
                  >
                    {restoreArmed ? 'Confirm?' : 'Restore'}
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        {displayError && (
          <div className="gauth-status err" role="alert" id="googleAuthMsg">
            {displayError}
          </div>
        )}
        {displayInfo && (
          <div className="gauth-status" role="status" id="googleAuthMsg">
            {displayInfo}
          </div>
        )}
      </div>
    </>
  );
};
