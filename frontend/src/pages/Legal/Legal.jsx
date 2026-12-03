import React from 'react';
import { Link } from 'react-router-dom';
import './Legal.css';

const Legal = ({ mode = 'privacy' }) => {
  const isPrivacy = mode === 'privacy';

  return (
    <main className="legal-page">
      <div className="legal-card">
        <div className="legal-header">
          <h1>{isPrivacy ? 'Privacy Policy' : 'Terms of Service'}</h1>
          <p className="legal-updated">Last updated: December 2026</p>
        </div>

        {isPrivacy ? (
          <div className="legal-body">
            <section>
              <h2>1. Information We Collect</h2>
              <p>
                When you create an account or sign in to Tomato using email/password or Google Sign-In,
                we collect your name, email address, and optional profile picture strictly to authenticate
                your session, manage your orders, and save your delivery addresses and favorites.
              </p>
            </section>
            <section>
              <h2>2. How We Use Your Data</h2>
              <p>
                Your information is used solely to process food delivery orders, send password-reset
                verification codes when requested, and improve your ordering experience. We never sell or
                rent your personal data to third parties.
              </p>
            </section>
            <section>
              <h2>3. Google User Data</h2>
              <p>
                If you sign in with Google, Tomato only requests your basic profile (`name`, `email`, and
                `picture`) via Google Identity Services to create or match your Tomato account.
              </p>
            </section>
            <section>
              <h2>4. Contact</h2>
              <p>
                For any privacy or account deletion requests, email us at{' '}
                <a href="mailto:dharamvir78914@gmail.com">dharamvir78914@gmail.com</a>.
              </p>
            </section>
          </div>
        ) : (
          <div className="legal-body">
            <section>
              <h2>1. Acceptance of Terms</h2>
              <p>
                By accessing or placing orders on Tomato, you agree to use the service lawfully and provide
                accurate delivery and contact details.
              </p>
            </section>
            <section>
              <h2>2. Accounts &amp; Security</h2>
              <p>
                You are responsible for maintaining the confidentiality of your account credentials and
                password reset codes.
              </p>
            </section>
            <section>
              <h2>3. Contact</h2>
              <p>
                Questions regarding these terms can be sent to{' '}
                <a href="mailto:dharamvir78914@gmail.com">dharamvir78914@gmail.com</a>.
              </p>
            </section>
          </div>
        )}

        <div className="legal-footer-links">
          <Link to="/">← Back to Home</Link>
          <Link to={isPrivacy ? '/terms' : '/privacy-policy'}>
            {isPrivacy ? 'View Terms of Service' : 'View Privacy Policy'}
          </Link>
        </div>
      </div>
    </main>
  );
};

export default Legal;
