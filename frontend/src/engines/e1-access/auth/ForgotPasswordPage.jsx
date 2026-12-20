import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../../app/api';
import { FieldError, SignInError } from './shared';
import AuthShell from './AuthShell';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// FR-04: request a password reset link
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErr, setFieldErr] = useState({});
  const [result, setResult] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    const cleaned = email.trim();
    if (!cleaned) {
      setFieldErr({ email: 'Email address is required' });
      return;
    }
    if (!EMAIL.test(cleaned)) {
      setFieldErr({ email: 'Enter a valid email address.' });
      return;
    }
    setBusy(true);
    setError(null);
    setFieldErr({});
    try {
      const data = await api('/auth/forgot-password', {
        method: 'POST',
        body: { email: cleaned },
        auth: false,
      });
      setResult(data);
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
      title="Forgot password"
      sub="Enter your email address to get a password reset link."
      foot={<>Remembered it? <Link to="/login">Back to sign in</Link></>}
    >
      <SignInError error={error} />
      {result ? (
        <div className="bg-auth-form">
          <div className="auth-note">{result.message}</div>
          {result.resetToken && (
            <div className="auth-note" style={{ marginTop: 12 }}>
              <p style={{ margin: '0 0 8px' }}>
                Local dev mode (no email server): use this link within {result.expiresInMinutes} minutes.
              </p>
              <Link
                className="bg-btn cream"
                to={`/reset-password?token=${encodeURIComponent(result.resetToken)}`}
              >
                Open reset password page
              </Link>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="bg-auth-form">
          <label htmlFor="fp-em">Email address</label>
          <input
            id="fp-em"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setFieldErr({});
            }}
            autoComplete="email"
            autoFocus
            className={fieldErr.email ? 'bad' : ''}
            aria-invalid={!!fieldErr.email}
          />
          <FieldError>{fieldErr.email}</FieldError>
          <div className="bg-auth-submit">
            <button className="bg-btn cream" disabled={busy}>
              {busy ? 'Sending' : 'Get reset link'}
            </button>
          </div>
        </form>
      )}
    </AuthShell>
  );
}
