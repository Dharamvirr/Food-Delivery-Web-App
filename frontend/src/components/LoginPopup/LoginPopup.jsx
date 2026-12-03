import React, { useContext, useEffect, useId, useRef, useState } from 'react';
import './LoginPopup.css';
import axios from 'axios';
import { StoreContext } from '../../context/StoreContext';
import { toast } from 'react-toastify';
import { ArrowLeft, Eye, EyeOff, KeyRound, Mail, X } from 'lucide-react';

const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

const LoginPopup = ({ setShowLogin }) => {
  const { setToken, setUser, url, googleClientId } = useContext(StoreContext);

  const [currState, setCurrState] = useState('Login'); // 'Login' | 'Sign Up' | 'Forgot Password'
  const [forgotStep, setForgotStep] = useState('email'); // 'email' | 'reset'
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleReady, setIsGoogleReady] = useState(false);
  const [statusMessage, setStatusMessage] = useState({ type: '', text: '' });

  const [data, setData] = useState({
    name: '',
    email: '',
    password: '',
    otp: '',
    newPassword: '',
  });

  const dialogRef = useRef(null);
  const googleBtnRef = useRef(null);
  const firstInputRef = useRef(null);

  const baseId = useId();
  const titleId = `${baseId}-title`;
  const nameId = `${baseId}-name`;
  const emailId = `${baseId}-email`;
  const passwordId = `${baseId}-password`;
  const passwordHintId = `${baseId}-password-hint`;
  const otpId = `${baseId}-otp`;
  const newPasswordId = `${baseId}-new-password`;
  const newPasswordHintId = `${baseId}-new-password-hint`;
  const termsId = `${baseId}-terms`;

  // Open native modal dialog and support light-dismiss fallback for Safari
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (!dialog.open) {
      dialog.showModal();
    }

    const handleClose = () => {
      dialog.returnValue = '';
      setShowLogin(false);
    };

    dialog.addEventListener('close', handleClose);

    // Fallback light-dismiss when closedby attribute is unsupported
    let cleanupFallback = null;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (e) => {
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        );
      };
      let pressedOutside = false;
      const onPointerDown = (e) => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e) => {
        if (pressedOutside && isOutside(e)) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      cleanupFallback = () => {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (cleanupFallback) cleanupFallback();
    };
  }, [setShowLogin]);

  const handleGoogleCredential = async (credentialResponse) => {
    const credential = credentialResponse?.credential;
    if (!credential) {
      toast.error('Google sign-in did not return a valid credential.');
      return;
    }

    setIsSubmitting(true);
    setStatusMessage({ type: '', text: '' });
    try {
      const response = await axios.post(`${url}/api/user/google`, { credential }, { timeout: 25000 });
      if (response.data.success) {
        setToken(response.data.token);
        if (response.data.user) setUser(response.data.user);
        localStorage.setItem('token', response.data.token);
        toast.success(
          response.data.isNewUser
            ? 'Account created with Google! Welcome to Tomato.'
            : 'Signed in with Google! Welcome back.'
        );
        dialogRef.current?.close();
      } else {
        const msg = response.data.message || 'Google authentication failed.';
        setStatusMessage({ type: 'error', text: msg });
        toast.error(msg);
      }
    } catch (error) {
      console.error('Google auth error:', error);
      const errMsg =
        error.response?.data?.message || 'Failed to reach server for Google Sign-In.';
      setStatusMessage({ type: 'error', text: errMsg });
      toast.error(errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Keep latest callback ref for Google GIS initialization
  const googleCallbackRef = useRef(handleGoogleCredential);
  googleCallbackRef.current = handleGoogleCredential;

  // Render official Google Identity Services button when configured
  useEffect(() => {
    if (currState === 'Forgot Password' || !googleClientId) {
      setIsGoogleReady(false);
      return;
    }

    let cancelled = false;
    let pollTimer = null;

    const initGoogleButton = () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) {
        return false;
      }
      try {
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: (res) => googleCallbackRef.current(res),
          ux_mode: 'popup',
        });
        googleBtnRef.current.innerHTML = '';
        const containerWidth = Math.min(356, googleBtnRef.current.offsetWidth || 356);
        window.google.accounts.id.renderButton(googleBtnRef.current, {
          theme: 'outline',
          size: 'large',
          type: 'standard',
          shape: 'rectangular',
          text: currState === 'Sign Up' ? 'signup_with' : 'signin_with',
          logo_alignment: 'left',
          width: containerWidth,
        });
        setIsGoogleReady(true);
        return true;
      } catch (err) {
        console.error('Google GIS init error:', err);
        setIsGoogleReady(false);
        return true;
      }
    };

    if (!initGoogleButton()) {
      let attempts = 0;
      pollTimer = setInterval(() => {
        attempts += 1;
        if (initGoogleButton() || attempts > 25) {
          clearInterval(pollTimer);
        }
      }, 200);
    }

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [currState, googleClientId]);

  const onChangeHandler = (event) => {
    const { name, value } = event.target;
    setData((prev) => ({ ...prev, [name]: value }));
    if (statusMessage.text) {
      setStatusMessage({ type: '', text: '' });
    }
  };

  const switchMode = (nextState) => {
    setCurrState(nextState);
    setShowPassword(false);
    setStatusMessage({ type: '', text: '' });
    if (nextState === 'Forgot Password') {
      setForgotStep('email');
    }
    requestAnimationFrame(() => {
      firstInputRef.current?.focus();
    });
  };

  const handleFallbackGoogleClick = () => {
    if (!googleClientId) {
      const msg =
        'Google Sign-In needs a Google OAuth Client ID. Set GOOGLE_CLIENT_ID in backend/.env (or VITE_GOOGLE_CLIENT_ID in frontend/.env).';
      setStatusMessage({ type: 'info', text: msg });
      toast.info('Configure GOOGLE_CLIENT_ID in .env to enable Google Sign-In');
      return;
    }

    if (window.google?.accounts?.id) {
      window.google.accounts.id.prompt();
    } else {
      const msg = 'Google Sign-In script is still loading or blocked. Please check your connection.';
      setStatusMessage({ type: 'error', text: msg });
      toast.error(msg);
    }
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    setIsSubmitting(true);
    setStatusMessage({ type: '', text: '' });

    try {
      if (currState === 'Login' || currState === 'Sign Up') {
        const endpoint =
          currState === 'Login' ? `${url}/api/user/login` : `${url}/api/user/register`;
        const payload =
          currState === 'Login'
            ? { email: data.email.trim(), password: data.password }
            : { name: data.name.trim(), email: data.email.trim(), password: data.password };

        const response = await axios.post(endpoint, payload, { timeout: 25000 });
        if (response.data.success) {
          setToken(response.data.token);
          if (response.data.user) setUser(response.data.user);
          localStorage.setItem('token', response.data.token);
          toast.success(
            currState === 'Login'
              ? 'Logged in successfully! Welcome back.'
              : 'Account created successfully!'
          );
          dialogRef.current?.close();
        } else {
          const msg = response.data.message || 'Authentication failed';
          setStatusMessage({ type: 'error', text: msg });
          toast.error(msg);
        }
        return;
      }

      // Forgot Password flow
      if (forgotStep === 'email') {
        const response = await axios.post(
          `${url}/api/user/forgot-password`,
          { email: data.email.trim() },
          { timeout: 25000 }
        );
        if (response.data.success) {
          setForgotStep('reset');
          setStatusMessage({
            type: response.data.emailSent ? 'success' : 'info',
            text: response.data.message,
          });
          toast.success(
            response.data.emailSent
              ? 'Verification code sent to your email!'
              : 'Reset code generated (check server console).'
          );
        } else {
          setStatusMessage({ type: 'error', text: response.data.message });
          toast.error(response.data.message);
        }
      } else {
        const response = await axios.post(
          `${url}/api/user/reset-password`,
          {
            email: data.email.trim(),
            otp: data.otp.trim(),
            newPassword: data.newPassword,
          },
          { timeout: 25000 }
        );
        if (response.data.success) {
          toast.success(response.data.message || 'Password reset successful!');
          setData((prev) => ({
            ...prev,
            password: '',
            otp: '',
            newPassword: '',
          }));
          switchMode('Login');
          setStatusMessage({
            type: 'success',
            text: 'Password updated! Sign in with your new password.',
          });
        } else {
          setStatusMessage({ type: 'error', text: response.data.message });
          toast.error(response.data.message);
        }
      }
    } catch (error) {
      console.error('Auth error:', error);
      const errMsg =
        error.code === 'ECONNABORTED'
          ? 'Server request timed out. Please try again in a few seconds.'
          : error.response?.data?.message ||
            'Failed to reach server. Please check your connection.';
      setStatusMessage({ type: 'error', text: errMsg });
      toast.error(errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendCode = async () => {
    if (isSubmitting || !data.email.trim()) return;
    setIsSubmitting(true);
    try {
      const response = await axios.post(
        `${url}/api/user/forgot-password`,
        { email: data.email.trim() },
        { timeout: 25000 }
      );
      if (response.data.success) {
        setStatusMessage({
          type: response.data.emailSent ? 'success' : 'info',
          text: response.data.message,
        });
        toast.success('New verification code generated!');
      } else {
        toast.error(response.data.message);
      }
    } catch (err) {
      console.error('Resend code error:', err);
      toast.error('Unable to resend code right now.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const headingText =
    currState === 'Forgot Password'
      ? forgotStep === 'email'
        ? 'Forgot Password'
        : 'Reset Password'
      : currState === 'Login'
      ? 'Sign In'
      : 'Create Account';

  return (
    <dialog
      ref={dialogRef}
      className="login-popup-dialog"
      closedby="any"
      aria-labelledby={titleId}
    >
      <div className="login-popup-container">
        <div className="login-popup-title">
          <div className="login-popup-heading-group">
            {currState === 'Forgot Password' && (
              <button
                type="button"
                className="login-back-btn"
                onClick={() =>
                  forgotStep === 'reset'
                    ? setForgotStep('email')
                    : switchMode('Login')
                }
                aria-label="Go back"
              >
                <ArrowLeft size={18} />
              </button>
            )}
            <h1 id={titleId}>{headingText}</h1>
          </div>
          <button
            type="button"
            className="login-close-btn"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close sign-in dialog"
          >
            <X size={18} />
          </button>
        </div>

        {statusMessage.text && (
          <div
            role="status"
            aria-live="polite"
            className={`login-status-banner login-status-${statusMessage.type || 'info'}`}
          >
            {statusMessage.text}
          </div>
        )}

        <form onSubmit={handleAuthSubmit} className="login-popup-form">
          {currState === 'Sign Up' && (
            <div className="login-field">
              <label htmlFor={nameId}>Full name</label>
              <input
                ref={firstInputRef}
                id={nameId}
                name="name"
                onChange={onChangeHandler}
                value={data.name}
                type="text"
                autoComplete="name"
                enterKeyHint="next"
                placeholder="Your full name"
                required
                autoFocus
              />
            </div>
          )}

          {(currState !== 'Forgot Password' || forgotStep === 'email') && (
            <div className="login-field">
              <label htmlFor={emailId}>Email address</label>
              <input
                ref={currState !== 'Sign Up' ? firstInputRef : undefined}
                id={emailId}
                name="email"
                onChange={onChangeHandler}
                value={data.email}
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint={currState === 'Forgot Password' ? 'send' : 'next'}
                placeholder="you@example.com"
                required
                autoFocus={currState !== 'Sign Up'}
              />
              <span className="login-field-error">
                Please enter a valid email address (e.g. you@example.com).
              </span>
            </div>
          )}

          {(currState === 'Login' || currState === 'Sign Up') && (
            <div className="login-field">
              <div className="login-label-row">
                <label htmlFor={passwordId}>Password</label>
                {currState === 'Login' && (
                  <button
                    type="button"
                    className="login-forgot-link"
                    onClick={() => switchMode('Forgot Password')}
                  >
                    Forgot password?
                  </button>
                )}
              </div>

              {currState === 'Sign Up' && (
                <span id={passwordHintId} className="login-field-hint">
                  At least 8 characters
                </span>
              )}

              <div className="login-password-wrapper">
                <input
                  id={passwordId}
                  name="password"
                  onChange={onChangeHandler}
                  value={data.password}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={currState === 'Login' ? 'current-password' : 'new-password'}
                  minLength={currState === 'Sign Up' ? 8 : undefined}
                  aria-describedby={currState === 'Sign Up' ? passwordHintId : undefined}
                  enterKeyHint="done"
                  placeholder={currState === 'Sign Up' ? 'Create a password' : 'Enter your password'}
                  required
                />
                <button
                  type="button"
                  className="login-password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {currState === 'Sign Up' && (
                <span className="login-field-error">
                  Password must be at least 8 characters long.
                </span>
              )}
            </div>
          )}

          {currState === 'Forgot Password' && forgotStep === 'email' && (
            <p className="login-helper-copy">
              <Mail size={15} aria-hidden="true" />
              <span>
                Enter your registered email and we&apos;ll send a 6-digit verification code and reset link.
              </span>
            </p>
          )}

          {currState === 'Forgot Password' && forgotStep === 'reset' && (
            <>
              <div className="login-field">
                <label htmlFor={otpId}>6-digit verification code</label>
                <span className="login-field-hint">
                  Sent to <strong>{data.email}</strong>
                </span>
                <input
                  ref={firstInputRef}
                  id={otpId}
                  name="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  enterKeyHint="next"
                  placeholder="Enter 6-digit code"
                  value={data.otp}
                  onChange={onChangeHandler}
                  required
                  autoFocus
                />
                <span className="login-field-error">
                  Enter the 6-digit numeric verification code.
                </span>
              </div>

              <div className="login-field">
                <label htmlFor={newPasswordId}>New password</label>
                <span id={newPasswordHintId} className="login-field-hint">
                  At least 8 characters
                </span>
                <div className="login-password-wrapper">
                  <input
                    id={newPasswordId}
                    name="newPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={8}
                    aria-describedby={newPasswordHintId}
                    enterKeyHint="done"
                    placeholder="Enter new password"
                    value={data.newPassword}
                    onChange={onChangeHandler}
                    required
                  />
                  <button
                    type="button"
                    className="login-password-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-pressed={showPassword}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                <span className="login-field-error">
                  New password must be at least 8 characters long.
                </span>
              </div>

              <div className="login-resend-row">
                <button
                  type="button"
                  className="login-link-btn"
                  onClick={handleResendCode}
                  disabled={isSubmitting}
                >
                  Resend code
                </button>
                <button
                  type="button"
                  className="login-link-btn"
                  onClick={() => setForgotStep('email')}
                >
                  Change email
                </button>
              </div>
            </>
          )}

          {(currState === 'Login' || currState === 'Sign Up') && (
            <div className="login-popup-condition">
              <input id={termsId} type="checkbox" defaultChecked={currState === 'Login'} required />
              <label htmlFor={termsId}>
                By continuing, I agree to the Terms of Use &amp; Privacy Policy.
              </label>
            </div>
          )}

          <button
            type="submit"
            className="login-submit-btn"
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              'Please wait...'
            ) : currState === 'Login' ? (
              'Sign In'
            ) : currState === 'Sign Up' ? (
              'Create account'
            ) : forgotStep === 'email' ? (
              'Send verification code'
            ) : (
              <>
                <KeyRound size={16} aria-hidden="true" /> Reset password
              </>
            )}
          </button>
        </form>

        {(currState === 'Login' || currState === 'Sign Up') && (
          <div className="login-oauth-section">
            <div className="login-divider">
              <span>or</span>
            </div>

            {/* Official Google GIS button container when GOOGLE_CLIENT_ID is configured */}
            <div
              ref={googleBtnRef}
              className={`login-google-gis-host ${isGoogleReady ? 'visible' : 'hidden'}`}
            />

            {/* Fallback / unconfigured Google button */}
            {!isGoogleReady && (
              <button
                type="button"
                className="login-google-btn"
                onClick={handleFallbackGoogleClick}
                disabled={isSubmitting}
              >
                <GoogleIcon />
                <span>
                  {currState === 'Sign Up' ? 'Sign up with Google' : 'Sign in with Google'}
                </span>
              </button>
            )}
          </div>
        )}

        <div className="login-footer-switch">
          {currState === 'Login' ? (
            <p>
              New to Tomato?{' '}
              <button type="button" className="login-switch-btn" onClick={() => switchMode('Sign Up')}>
                Create an account
              </button>
            </p>
          ) : currState === 'Sign Up' ? (
            <p>
              Already have an account?{' '}
              <button type="button" className="login-switch-btn" onClick={() => switchMode('Login')}>
                Sign in here
              </button>
            </p>
          ) : (
            <p>
              Remembered your password?{' '}
              <button type="button" className="login-switch-btn" onClick={() => switchMode('Login')}>
                Back to Sign In
              </button>
            </p>
          )}
        </div>
      </div>
    </dialog>
  );
};

export default LoginPopup;
