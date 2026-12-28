import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { post } from '../lib/api';
import { homeFor } from '../lib/nav';
import { EDITORIAL } from '../lib/imagery';
import { Field, Modal, Spinner } from '../components/ui';

const REMEMBER_KEY = 'automora.loginEmail';

function AuthMonogram() {
  return (
    <svg className="auth__monogram" viewBox="0 0 72 72" aria-hidden="true">
      <path d="M15 57 36 12l21 45" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="miter" strokeLinecap="square" />
      <path d="M24 40h24" fill="none" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round" />
      <path d="M45.5 41.5c4.3-3.7 7.1-8.1 8.2-13.2" fill="none" stroke="currentColor" strokeWidth="0.75" strokeLinecap="round" />
      <circle cx="54.2" cy="27.2" r="1.15" fill="currentColor" />
    </svg>
  );
}

function AuthWordmark() {
  return (
    <div className="auth__wordmark" aria-label="Automora Atelier">
      <strong>AUTOMORA</strong>
      <span><i /> ATELIER <i /></span>
    </div>
  );
}

function FieldError({ message }) {
  return (
    <div className="auth__error" role="alert" aria-live="polite">
      <AlertCircle size={15} strokeWidth={1.8} />
      <span>{message}</span>
    </div>
  );
}

export default function Login() {
  const { status, user, login } = useAuth();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();
  const [email, setEmail] = useState(() => localStorage.getItem(REMEMBER_KEY) || '');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(() => Boolean(localStorage.getItem(REMEMBER_KEY)));
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);

  if (status === 'authenticated') {
    return <Navigate to={homeFor(user?.permissions || [])} replace />;
  }

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      const signedIn = await login(email.trim(), password, remember);
      if (remember) localStorage.setItem(REMEMBER_KEY, email.trim());
      else localStorage.removeItem(REMEMBER_KEY);
      success(`Welcome, ${signedIn.name.split(' ')[0]}`, 'The house is in order.');
      navigate(homeFor(signedIn.permissions || []), { replace: true });
    } catch (error) {
      const detail = error.details?.errors?.[0]?.message;
      setFormError(detail || error.message);
    } finally {
      setBusy(false);
    }
  };

  const requestReset = async (event) => {
    event.preventDefault();
    setForgotBusy(true);
    try {
      const { message } = await post('/auth/forgot-password', { email: forgotEmail.trim() });
      success('Request received', message);
      setForgotOpen(false);
    } catch (error) {
      toastError(error.message);
    } finally {
      setForgotBusy(false);
    }
  };

  return (
    <div className="auth">
      <section className="auth__visual" aria-label="Automora Atelier — the house atelier">
        <div className="auth__photo-stage">
          <img
            className="auth__photo"
            src={EDITORIAL.authScene}
            alt="An Automora atelier mannequin wearing a taupe tailored suit with a measuring tape"
          />
        </div>

        <header className="auth__visual-top">
          <AuthWordmark />
          <span className="auth__visual-private">
            Private staff entrance
            <br />
            MMXXVI
          </span>
        </header>
      </section>

      <section className="auth__panel">
        <div className="auth__panel-curl" aria-hidden="true" />

        <div className="auth__card">
          <header className="auth__brand">
            <AuthMonogram />
            <strong>AUTOMORA</strong>
            <span><i /> ATELIER <i /></span>
          </header>

          <div className="auth__body">
            <div className="auth__head">
              <h1>Welcome Back</h1>
              <p>Sign in to access your Atelier ERP dashboard</p>
            </div>

            <form className="auth__form" onSubmit={submit}>
              <label className="auth__field">
                <Mail size={18} strokeWidth={1.6} aria-hidden="true" />
                <span className="sr-only">Email address</span>
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="username"
                  placeholder="Email address"
                  required
                />
              </label>

              <label className="auth__field">
                <Lock size={18} strokeWidth={1.6} aria-hidden="true" />
                <span className="sr-only">Password</span>
                <input
                  type={show ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  placeholder="Password"
                  required
                />
                <button
                  type="button"
                  className="auth__reveal"
                  onClick={() => setShow((value) => !value)}
                  aria-label={show ? 'Hide password' : 'Show password'}
                >
                  {show ? <EyeOff size={17} strokeWidth={1.7} /> : <Eye size={17} strokeWidth={1.7} />}
                </button>
              </label>

              <div className="auth__options">
                <label className="auth__remember">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(event) => setRemember(event.target.checked)}
                  />
                  <span>Remember me</span>
                </label>
                <button
                  type="button"
                  className="auth__forgot"
                  onClick={() => {
                    setForgotEmail(email);
                    setForgotOpen(true);
                  }}
                >
                  Forgot password?
                </button>
              </div>

              <button type="submit" className="auth__submit" disabled={busy} aria-busy={busy}>
                <span>{busy ? 'Signing in…' : 'Sign In'}</span>
                {busy ? <Spinner /> : <ArrowRight size={17} strokeWidth={1.9} />}
              </button>

              {formError ? <FieldError message={formError} /> : null}
            </form>
          </div>

          <footer className="auth__foot">
            <span>Automora Atelier ERP</span>
          </footer>
        </div>
      </section>

      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Forgot your password?"
        description="A house administrator will review the request. Email delivery follows the configured house provider."
        footer={
          <>
            <button type="button" className="btn btn--quiet" onClick={() => setForgotOpen(false)} disabled={forgotBusy}>
              Cancel
            </button>
            <button type="submit" form="forgot-form" className="btn btn--primary" disabled={forgotBusy}>
              {forgotBusy ? <Spinner /> : null} Send request
            </button>
          </>
        }
      >
        <form id="forgot-form" className="stack" onSubmit={requestReset}>
          <Field label="Email address" required>
            <input
              className="input"
              type="email"
              value={forgotEmail}
              onChange={(event) => setForgotEmail(event.target.value)}
              required
              placeholder="name@automora.house"
            />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
