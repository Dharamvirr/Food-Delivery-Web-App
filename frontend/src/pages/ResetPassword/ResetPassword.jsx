import React, { useContext, useId, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'react-toastify';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { StoreContext } from '../../context/StoreContext';
import './ResetPassword.css';

const ResetPassword = ({ setShowLogin }) => {
  const { url } = useContext(StoreContext);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const tokenFromUrl = searchParams.get('token') || '';
  const emailFromUrl = searchParams.get('email') || '';

  const [email, setEmail] = useState(emailFromUrl);
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const baseId = useId();
  const emailId = `${baseId}-email`;
  const otpId = `${baseId}-otp`;
  const passwordId = `${baseId}-password`;
  const passwordHintId = `${baseId}-password-hint`;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    setIsSubmitting(true);
    try {
      const payload = {
        email: email.trim(),
        newPassword,
        ...(tokenFromUrl ? { token: tokenFromUrl } : { otp: otp.trim() }),
      };

      const response = await axios.post(`${url}/api/user/reset-password`, payload, { timeout: 25000 });
      if (response.data.success) {
        toast.success(response.data.message || 'Password reset successful!');
        navigate('/');
        if (setShowLogin) {
          setShowLogin(true);
        }
      } else {
        toast.error(response.data.message || 'Failed to reset password');
      }
    } catch (error) {
      console.error('Reset password error:', error);
      toast.error(error.response?.data?.message || 'Could not reset password. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="reset-password-page">
      <div className="reset-password-card">
        <h1>Reset Your Password</h1>
        <p className="reset-password-subtitle">
          {tokenFromUrl
            ? 'Enter a new password for your Tomato account.'
            : 'Enter your email, 6-digit verification code, and new password.'}
        </p>

        <form onSubmit={handleSubmit} className="reset-password-form">
          <div className="reset-field">
            <label htmlFor={emailId}>Email address</label>
            <input
              id={emailId}
              name="email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required={!tokenFromUrl}
              readOnly={Boolean(emailFromUrl && tokenFromUrl)}
            />
          </div>

          {!tokenFromUrl && (
            <div className="reset-field">
              <label htmlFor={otpId}>6-digit verification code</label>
              <input
                id={otpId}
                name="otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="Enter 6-digit code"
                required
              />
            </div>
          )}

          <div className="reset-field">
            <label htmlFor={passwordId}>New password</label>
            <span id={passwordHintId} className="reset-field-hint">
              At least 8 characters
            </span>
            <div className="reset-password-wrapper">
              <input
                id={passwordId}
                name="newPassword"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={8}
                aria-describedby={passwordHintId}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new password"
                required
              />
              <button
                type="button"
                className="reset-password-toggle"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button type="submit" className="reset-submit-btn" disabled={isSubmitting}>
            <KeyRound size={16} aria-hidden="true" />
            <span>{isSubmitting ? 'Updating password...' : 'Update password'}</span>
          </button>
        </form>
      </div>
    </main>
  );
};

export default ResetPassword;
