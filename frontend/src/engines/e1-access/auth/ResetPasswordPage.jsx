import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../../app/api';
import { FieldError, PasswordInput, SignInError } from './shared';
import AuthShell from './AuthShell';

// FR-04: set a new password using the reset token
export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const [token, setToken] = useState(params.get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErr, setFieldErr] = useState({});
  const [done, setDone] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!token.trim()) {
      errs.token = 'Reset token is required';
    }
    if (newPassword.length < 8) {
      errs.newPassword = 'Must be at least 8 characters';
    } else if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      errs.newPassword = 'Needs at least one letter and one number';
    }
    if (confirmPassword !== newPassword) {
      errs.confirmPassword = 'Passwords do not match';
    }
    if (Object.keys(errs).length) {
      setFieldErr(errs);
      return;
    }

    setBusy(true);
    setError(null);
    setFieldErr({});
    try {
      await api('/auth/reset-password', {
        method: 'POST',
        body: { token: token.trim(), newPassword },
        auth: false,
      });
      setDone(true);
    } catch (err) {
      setError(err);
      if (err.fields) {
        setFieldErr(err.fields);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Reset password"
      sub="Choose a new password for your account."
      foot={<>Need a new link? <Link to="/forgot-password">Request another reset link</Link></>}
    >
      <SignInError error={error} />
      {done ? (
        <div className="bg-auth-form">
          <div className="auth-note">Your password has been updated. All old sessions were signed out.</div>
          <div className="bg-auth-submit" style={{ marginTop: 12 }}>
            <Link className="bg-btn cream" to="/login">Sign in</Link>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="bg-auth-form">
          <label htmlFor="rp-token">Reset token</label>
          <input
            id="rp-token"
            type="text"
            value={token}
            onChange={(e) => {
              setToken(e.target.value);
              setFieldErr((p) => ({ ...p, token: undefined }));
            }}
            className={fieldErr.token ? 'bad' : ''}
            aria-invalid={!!fieldErr.token}
          />
          <FieldError>{fieldErr.token}</FieldError>

          <label htmlFor="rp-pw">New password</label>
          <PasswordInput
            id="rp-pw"
            value={newPassword}
            onChange={(e) => {
              setNewPassword(e.target.value);
              setFieldErr((p) => ({ ...p, newPassword: undefined }));
            }}
            invalid={!!fieldErr.newPassword}
          />
          <FieldError>{fieldErr.newPassword}</FieldError>

          <label htmlFor="rp-pw2">Confirm new password</label>
          <PasswordInput
            id="rp-pw2"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              setFieldErr((p) => ({ ...p, confirmPassword: undefined }));
            }}
            invalid={!!fieldErr.confirmPassword}
          />
          <FieldError>{fieldErr.confirmPassword}</FieldError>

          <div className="bg-auth-submit">
            <button className="bg-btn cream" disabled={busy}>
              {busy ? 'Updating' : 'Reset password'}
            </button>
          </div>
        </form>
      )}
    </AuthShell>
  );
}
