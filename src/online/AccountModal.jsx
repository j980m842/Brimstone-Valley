import { MyGold } from '../gold/Gold.jsx';
import React, { useState } from 'react';
import * as api from './asyncApi.js';
import { openLegal } from '../legal/openLegal.js';
import ExitButton from '../components/ExitButton.jsx';

// Sign in, create an account (13+), recover one, or (signed in) change the
// password, sign out or delete the account. Guests can delete their player too. Accounts are optional: guests play the same game,
// but an account carries matches from one device to another.
export default function AccountModal({ who, onClose, onSignedIn, onSignedOut }) {
  const signedIn = !!(who && who.username);
  const [mode, setMode] = useState(signedIn ? 'account' : 'signin'); // signin | create | forgot | code | account | password
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [code, setCode] = useState('');
  const [current, setCurrent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [confirmOut, setConfirmOut] = useState(false);
  const [ageOk, setAgeOk] = useState(false);
  const [deletePw, setDeletePw] = useState('');

  const go = (next) => { setMode(next); setError(''); setNote(''); setPassword(''); setPassword2(''); };
  const run = async (fn) => {
    setBusy(true);
    setError('');
    try { await fn(); } catch (e) { setError(e.message || String(e)); }
    setBusy(false);
  };

  const submitSignIn = (e) => {
    e.preventDefault();
    run(async () => {
      const { merged } = await api.signIn(username.trim(), password);
      onSignedIn && onSignedIn({ merged });
      onClose();
    });
  };
  const submitCreate = (e) => {
    e.preventDefault();
    if (password !== password2) { setError('The two passwords don’t match'); return; }
    if (!ageOk) { setError('Accounts are for players 13 and older. You can keep playing as a guest.'); return; }
    run(async () => {
      const out = await api.registerAccount(username.trim(), password);
      setRecoveryCode(out.recoveryCode);
      onSignedIn && onSignedIn({ created: true });
      go('code');
    });
  };
  const submitForgot = (e) => {
    e.preventDefault();
    if (password !== password2) { setError('The two passwords don’t match'); return; }
    run(async () => {
      await api.resetPassword(username.trim(), code.trim(), password);
      onSignedIn && onSignedIn({});
      onClose();
    });
  };
  const submitPassword = (e) => {
    e.preventDefault();
    if (password !== password2) { setError('The two new passwords don’t match'); return; }
    run(async () => {
      await api.changePassword(current, password);
      setCurrent('');
      go('account');
      setNote('Password changed.');
    });
  };
  const doDelete = (e) => {
    if (e) e.preventDefault();
    run(async () => {
      await api.deletePlayer(signedIn ? deletePw : '');
      setDeletePw('');
      onClose();
    });
  };
  const doSignOut = () => run(async () => {
    await onSignedOut();
    onClose();
  });

  const field = (label, value, set, props = {}) => (
    <label className="acct-field">
      <span>{label}</span>
      <input value={value} onChange={(e) => set(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} {...props} />
    </label>
  );

  return (
    <div className="acct-overlay" onClick={busy || mode === 'code' ? undefined : onClose}>
      <div className="acct-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Account">
        {mode !== 'code' ? <ExitButton sheet onClick={onClose} label="Close" disabled={busy} /> : null}
        {mode === 'signin' && (
          <form onSubmit={submitSignIn}>
            <h2 className="acct-title">Sign in</h2>
            <p className="acct-lead">Sign in on any phone or computer and your open matches come with you.</p>
            {field('Username', username, setUsername, { autoComplete: 'username', required: true })}
            {field('Password', password, setPassword, { type: 'password', autoComplete: 'current-password', required: true })}
            {error && <div className="acct-error">{error}</div>}
            <button className="acct-primary" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
            <div className="acct-links">
              <button type="button" onClick={() => go('create')}>Create an account</button>
              <button type="button" onClick={() => go('forgot')}>Forgot password?</button>
              {who && !signedIn ? <button type="button" onClick={() => go('delete')}>Delete my guest player</button> : null}
            </div>
            <p className="acct-small">No account needed to play. Matches you start as a guest join your account when you sign in.</p>
          </form>
        )}

        {mode === 'create' && (
          <form onSubmit={submitCreate}>
            <h2 className="acct-title">Create an account</h2>
            <p className="acct-lead">Keep your matches when you switch devices. {who && who.name ? `Your duels as ${who.name} come along.` : ''}</p>
            {field('Username', username, setUsername, { autoComplete: 'username', required: true, minLength: 3, maxLength: 20, pattern: '[A-Za-z0-9_\\-]{3,20}' })}
            <div className="acct-hint">3 to 20 letters, numbers, _ or -. Used to sign in.</div>
            {field('Password', password, setPassword, { type: 'password', autoComplete: 'new-password', required: true, minLength: 6 })}
            {field('Password again', password2, setPassword2, { type: 'password', autoComplete: 'new-password', required: true, minLength: 6 })}
            <label className="acct-check">
              <input type="checkbox" checked={ageOk} onChange={(e) => setAgeOk(e.target.checked)} />
              <span>
                I’m 13 or older and I agree to the{' '}
                <button type="button" className="acct-inline" onClick={() => openLegal('terms')}>Terms</button> and{' '}
                <button type="button" className="acct-inline" onClick={() => openLegal('privacy')}>Privacy Policy</button>.
              </span>
            </label>
            <div className="acct-hint">Under 13? You can still play everything as a guest.</div>
            {error && <div className="acct-error">{error}</div>}
            <button className="acct-primary" type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
            <div className="acct-links">
              <button type="button" onClick={() => go('signin')}>I have an account</button>
            </div>
          </form>
        )}

        {mode === 'code' && (
          <div>
            <h2 className="acct-title">Save your recovery code</h2>
            <p className="acct-lead">If you ever forget your password, this code is the only way back in. Write it down or screenshot it. It won’t be shown again.</p>
            <div className="acct-code">{recoveryCode}</div>
            <button
              className="acct-secondary"
              type="button"
              onClick={() => { navigator.clipboard?.writeText(recoveryCode).then(() => setNote('Copied.')).catch(() => {}); }}
            >Copy code</button>
            {note && <div className="acct-note">{note}</div>}
            <button className="acct-primary" type="button" onClick={onClose}>I saved it</button>
          </div>
        )}

        {mode === 'forgot' && (
          <form onSubmit={submitForgot}>
            <h2 className="acct-title">Forgot password</h2>
            <p className="acct-lead">Use the recovery code you saved when you made the account. Other devices will be signed out.</p>
            {field('Username', username, setUsername, { autoComplete: 'username', required: true })}
            {field('Recovery code', code, setCode, { required: true, placeholder: 'XXXX-XXXX-XXXX' })}
            {field('New password', password, setPassword, { type: 'password', autoComplete: 'new-password', required: true, minLength: 6 })}
            {field('New password again', password2, setPassword2, { type: 'password', autoComplete: 'new-password', required: true, minLength: 6 })}
            {error && <div className="acct-error">{error}</div>}
            <button className="acct-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Set new password'}</button>
            <div className="acct-links">
              <button type="button" onClick={() => go('signin')}>Back to sign in</button>
            </div>
          </form>
        )}

        {mode === 'account' && signedIn && (
          <div>
            <h2 className="acct-title">{who.username}</h2>
            <MyGold />
            <p className="acct-lead">Signed in. Your open matches are kept in your account, so you can pick them up on any device you sign in on.</p>
            {who.name && who.name !== who.username ? <p className="acct-small">Opponents see you as {who.name}.</p> : null}
            {note && <div className="acct-note">{note}</div>}
            {error && <div className="acct-error">{error}</div>}
            {confirmOut ? (
              <div className="acct-confirm">
                <span>Sign out on this device? Your matches stay in your account.</span>
                <button className="acct-danger" type="button" disabled={busy} onClick={doSignOut}>{busy ? 'Signing out…' : 'Yes, sign out'}</button>
                <button className="acct-secondary" type="button" onClick={() => setConfirmOut(false)}>Cancel</button>
              </div>
            ) : (
              <>
                <button className="acct-secondary" type="button" onClick={() => go('password')}>Change password</button>
                <button className="acct-danger" type="button" onClick={() => setConfirmOut(true)}>Sign out</button>
              </>
            )}
            <div className="acct-links">
              <button type="button" onClick={() => go('delete')}>Delete account</button>
            </div>
            <button className="acct-close" type="button" onClick={onClose}>Close</button>
          </div>
        )}

        {mode === 'delete' && (
          <form onSubmit={doDelete}>
            <h2 className="acct-title">{signedIn ? 'Delete your account?' : 'Delete your guest player?'}</h2>
            <p className="acct-lead">
              This removes {signedIn ? 'your account, ' : ''}your name, rating, saved games and alerts for good. It can’t be undone.
              Unfinished duels end as a win for your opponent; finished ones stay for them under “Deleted player”.
            </p>
            {signedIn ? field('Password', deletePw, setDeletePw, { type: 'password', autoComplete: 'current-password', required: true }) : null}
            {error && <div className="acct-error">{error}</div>}
            <button className="acct-danger acct-wide" type="submit" disabled={busy}>{busy ? 'Deleting…' : 'Delete for good'}</button>
            <div className="acct-links">
              <button type="button" onClick={() => go(signedIn ? 'account' : 'signin')}>Keep it</button>
            </div>
          </form>
        )}

        {mode === 'password' && (
          <form onSubmit={submitPassword}>
            <h2 className="acct-title">Change password</h2>
            {field('Current password', current, setCurrent, { type: 'password', autoComplete: 'current-password', required: true })}
            {field('New password', password, setPassword, { type: 'password', autoComplete: 'new-password', required: true, minLength: 6 })}
            {field('New password again', password2, setPassword2, { type: 'password', autoComplete: 'new-password', required: true, minLength: 6 })}
            {error && <div className="acct-error">{error}</div>}
            <button className="acct-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
            <div className="acct-links">
              <button type="button" onClick={() => go('account')}>Back</button>
            </div>
          </form>
        )}

        {mode !== 'code' && mode !== 'account' && (
          <button className="acct-close" type="button" onClick={onClose} disabled={busy}>Close</button>
        )}
      </div>
    </div>
  );
}
