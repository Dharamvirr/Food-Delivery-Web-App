import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import validator from "validator";
import nodemailer from "nodemailer";
import { OAuth2Client } from "google-auth-library";
import userModel from "../models/userModel.js";

// Helper to create JWT token
const createToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET);
};

const normalizeEmail = (email) => String(email || "").trim().toLowerCase();

const hashResetValue = (value) =>
  crypto.createHash("sha256").update(String(value)).digest("hex");

const safeCompareHashes = (a, b) => {
  if (!a || !b) return false;
  const bufA = Buffer.from(String(a), "utf8");
  const bufB = Buffer.from(String(b), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

const getMailTransporter = () => {
  const timeoutOpts = {
    connectionTimeout: 7000,
    greetingTimeout: 7000,
    socketTimeout: 10000,
  };

  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    const port = Number(process.env.SMTP_PORT || 587);
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE === "true" || port === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
      ...timeoutOpts,
    });
  }

  if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
    return nodemailer.createTransport({
      service: process.env.EMAIL_SERVICE || "gmail",
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
      ...timeoutOpts,
    });
  }

  return null;
};

const sendTransactionalEmail = async ({ to, subject, text, html }) => {
  const senderEmail =
    process.env.EMAIL_FROM || process.env.SMTP_USER || process.env.EMAIL_USER || "no-reply@tomato-app.com";

  // 1. Brevo HTTP API (Port 443 - works on Render Free Tier where SMTP ports are blocked)
  if (process.env.BREVO_API_KEY) {
    const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "api-key": process.env.BREVO_API_KEY,
      },
      body: JSON.stringify({
        sender: { name: "Tomato Food Delivery", email: senderEmail },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      const errBody = await resp.text();
      throw new Error(`Brevo API error (${resp.status}): ${errBody}`);
    }
    return { sent: true, provider: "brevo" };
  }

  // 2. Resend HTTP API (Port 443 - works on Render Free Tier)
  if (process.env.RESEND_API_KEY) {
    const fromHeader = process.env.RESEND_FROM || `Tomato Food Delivery <${senderEmail}>`;
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader,
        to: [to],
        subject,
        text,
        html,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      const errBody = await resp.text();
      throw new Error(`Resend API error (${resp.status}): ${errBody}`);
    }
    return { sent: true, provider: "resend" };
  }

  // 3. Custom HTTPS Email Webhook (e.g. Google Apps Script Web App)
  if (process.env.EMAIL_WEBHOOK_URL) {
    const resp = await fetch(process.env.EMAIL_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to,
        subject,
        text,
        html,
        secret: process.env.EMAIL_WEBHOOK_SECRET || "",
      }),
      signal: AbortSignal.timeout(12000),
    });
    const rawText = await resp.text();
    if (!resp.ok) {
      throw new Error(`Email webhook error (${resp.status}): ${rawText}`);
    }
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && parsed.ok === false) {
        throw new Error(parsed.error || "Email webhook rejected request");
      }
    } catch (parseErr) {
      if (parseErr instanceof SyntaxError) {
        // Non-JSON 2xx response from custom webhook is acceptable
      } else {
        throw parseErr;
      }
    }
    return { sent: true, provider: "webhook" };
  }

  // 4. Nodemailer SMTP (works locally & on paid Render plans; Render Free Tier blocks ports 25/465/587)
  const transporter = getMailTransporter();
  if (transporter) {
    await transporter.sendMail({
      from: `"Tomato Food Delivery" <${senderEmail}>`,
      to,
      subject,
      text,
      html,
    });
    return { sent: true, provider: "smtp" };
  }

  return { sent: false, provider: null };
};

// Public auth configuration (safe values only)
const getAuthConfig = async (req, res) => {
  res.json({
    success: true,
    googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  });
};

// Login user
const loginUser = async (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail || !password) {
    return res.json({ success: false, message: "Email and password are required" });
  }

  try {
    const user = await userModel.findOne({ email: normalizedEmail });
    if (!user) {
      return res.json({ success: false, message: "User does not exist" });
    }

    if (!user.password) {
      return res.json({
        success: false,
        message: "This account uses Google Sign-In. Please continue with Google or use Forgot Password to set a password.",
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.json({ success: false, message: "Invalid credentials" });
    }

    const token = createToken(user._id);
    res.json({
      success: true,
      token,
      user: { name: user.name, email: user.email, avatar: user.avatar || "" },
    });
  } catch (error) {
    console.error("Login error:", error);
    res.json({ success: false, message: "Error during login" });
  }
};

// Register user
const registerUser = async (req, res) => {
  const { name, email, password } = req.body;
  const normalizedEmail = normalizeEmail(email);
  const trimmedName = String(name || "").trim();

  try {
    if (!trimmedName) {
      return res.json({ success: false, message: "Please enter your name" });
    }

    // Check if user already exists
    const exists = await userModel.findOne({ email: normalizedEmail });
    if (exists) {
      return res.json({ success: false, message: "User already exists" });
    }

    // Validating email format & strong password
    if (!validator.isEmail(normalizedEmail)) {
      return res.json({ success: false, message: "Please enter a valid email" });
    }
    if (!password || password.length < 8) {
      return res.json({ success: false, message: "Please enter a strong password (min 8 characters)" });
    }

    // Hash user password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const newUser = new userModel({
      name: trimmedName,
      email: normalizedEmail,
      password: hashedPassword,
      authProvider: "local",
    });
    const user = await newUser.save();
    const token = createToken(user._id);
    res.json({
      success: true,
      token,
      user: { name: user.name, email: user.email, avatar: user.avatar || "" },
    });
  } catch (error) {
    console.error("Register error:", error);
    res.json({ success: false, message: "Error during registration" });
  }
};

// Google Sign-In & Sign-Up (verifies Google ID token)
const googleAuth = async (req, res) => {
  const { credential } = req.body;
  const googleClientId = process.env.GOOGLE_CLIENT_ID;

  if (!googleClientId) {
    return res.json({
      success: false,
      message: "Google Sign-In is not configured on the server (missing GOOGLE_CLIENT_ID).",
    });
  }

  if (!credential) {
    return res.json({ success: false, message: "Missing Google credential token" });
  }

  try {
    const client = new OAuth2Client(googleClientId);
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: googleClientId,
    });

    const payload = ticket.getPayload();
    if (!payload || !payload.email || !payload.email_verified) {
      return res.json({
        success: false,
        message: "Google account email could not be verified",
      });
    }

    const normalizedEmail = normalizeEmail(payload.email);
    let user = await userModel.findOne({ email: normalizedEmail });
    let isNewUser = false;

    if (user) {
      let dirty = false;
      if (!user.googleId) {
        user.googleId = payload.sub;
        dirty = true;
      }
      if (!user.avatar && payload.picture) {
        user.avatar = payload.picture;
        dirty = true;
      }
      if (dirty) {
        await user.save();
      }
    } else {
      isNewUser = true;
      user = new userModel({
        name: payload.name || normalizedEmail.split("@")[0],
        email: normalizedEmail,
        authProvider: "google",
        googleId: payload.sub,
        avatar: payload.picture || "",
      });
      await user.save();
    }

    const token = createToken(user._id);
    res.json({
      success: true,
      token,
      isNewUser,
      user: { name: user.name, email: user.email, avatar: user.avatar || "" },
    });
  } catch (error) {
    console.error("Google auth error:", error);
    res.json({
      success: false,
      message: "Google verification failed. Please try again.",
    });
  }
};

// Forgot Password - generates 6-digit OTP + reset link token
const forgotPassword = async (req, res) => {
  const normalizedEmail = normalizeEmail(req.body.email);

  if (!validator.isEmail(normalizedEmail)) {
    return res.json({ success: false, message: "Please enter a valid email address" });
  }

  try {
    const user = await userModel.findOne({ email: normalizedEmail });
    const genericMessage =
      "If an account with that email exists, a 6-digit verification code and reset link have been sent.";

    if (!user) {
      return res.json({ success: true, emailSent: true, message: genericMessage });
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const rawToken = crypto.randomBytes(32).toString("hex");

    user.resetPasswordOtp = hashResetValue(otp);
    user.resetPasswordToken = hashResetValue(rawToken);
    user.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    const frontendUrl = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, "");
    const resetLink = `${frontendUrl}/reset-password?token=${rawToken}&email=${encodeURIComponent(normalizedEmail)}`;

    const mailResult = await sendTransactionalEmail({
      to: normalizedEmail,
      subject: "Reset your Tomato password",
      text: `Your Tomato password reset code is: ${otp}\n\nThis code expires in 15 minutes.\n\nOr reset directly via this link:\n${resetLink}\n\nIf you did not request this, you can safely ignore this email.`,
      html: `
        <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #f1f5f9; border-radius: 16px;">
          <h2 style="color: #e23744; margin: 0 0 12px;">Tomato Password Reset</h2>
          <p style="color: #334155; font-size: 15px; line-height: 1.5;">Use this 6-digit verification code to reset your password. It expires in <strong>15 minutes</strong>.</p>
          <div style="margin: 20px 0; padding: 16px; background: #fef2f2; border: 1px dashed #e23744; border-radius: 12px; text-align: center; font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #0f172a;">
            ${otp}
          </div>
          <p style="color: #334155; font-size: 14px;">Or click the button below to open the reset page directly:</p>
          <p style="margin: 18px 0;">
            <a href="${resetLink}" style="display: inline-block; padding: 12px 22px; background: #e23744; color: #ffffff; text-decoration: none; font-weight: 700; border-radius: 10px;">Reset Password</a>
          </p>
          <p style="color: #64748b; font-size: 12px;">If you did not request a password reset, you can safely ignore this email.</p>
        </div>
      `,
    });

    if (mailResult.sent) {
      return res.json({ success: true, emailSent: true, message: genericMessage });
    }

    // Mail transporter not configured: log to server console cleanly
    console.log(
      `[Password Reset - Email Not Configured] Email: ${normalizedEmail} | 6-Digit Code: ${otp} | Link: ${resetLink}`
    );

    return res.json({
      success: true,
      emailSent: false,
      message:
        "Reset code generated, but email delivery is not configured on the server yet. Check the backend console for the 6-digit code or configure BREVO_API_KEY / EMAIL_USER.",
    });
  } catch (error) {
    console.error("Forgot password error:", error);
    const isTimeout = error?.code === "ETIMEDOUT" || error?.code === "ECONNREFUSED" || /timeout/i.test(error?.message || "");
    res.json({
      success: false,
      message: isTimeout
        ? "Email server timed out. On Render Free Tier, outbound SMTP ports (465/587) are blocked — set BREVO_API_KEY or RESEND_API_KEY in backend env vars."
        : "Error processing password reset request",
    });
  }
};

// Verify 6-digit reset OTP before entering new password
const verifyResetCode = async (req, res) => {
  const normalizedEmail = normalizeEmail(req.body.email);
  const otp = String(req.body.otp || "").trim();

  if (!validator.isEmail(normalizedEmail) || !/^\d{6}$/.test(otp)) {
    return res.json({ success: false, message: "Please enter a valid email and 6-digit code" });
  }

  try {
    const user = await userModel.findOne({ email: normalizedEmail });
    if (
      !user ||
      !user.resetPasswordOtp ||
      !user.resetPasswordExpires ||
      user.resetPasswordExpires <= new Date()
    ) {
      return res.json({ success: false, message: "Reset code is invalid or has expired" });
    }

    const otpValid = safeCompareHashes(user.resetPasswordOtp, hashResetValue(otp));
    if (!otpValid) {
      return res.json({ success: false, message: "Incorrect verification code" });
    }

    res.json({ success: true, message: "Code verified" });
  } catch (error) {
    console.error("Verify reset code error:", error);
    res.json({ success: false, message: "Error verifying reset code" });
  }
};

// Reset Password using 6-digit OTP or URL token
const resetPassword = async (req, res) => {
  const { email, otp, token, newPassword } = req.body;
  const normalizedEmail = normalizeEmail(email);

  if (!newPassword || newPassword.length < 8) {
    return res.json({
      success: false,
      message: "Password must be at least 8 characters long",
    });
  }

  if (!otp && !token) {
    return res.json({
      success: false,
      message: "A verification code or reset token is required",
    });
  }

  try {
    let user = null;
    if (normalizedEmail) {
      user = await userModel.findOne({ email: normalizedEmail });
    } else if (token) {
      user = await userModel.findOne({
        resetPasswordToken: hashResetValue(token),
        resetPasswordExpires: { $gt: new Date() },
      });
    }

    if (!user || !user.resetPasswordExpires || user.resetPasswordExpires <= new Date()) {
      return res.json({
        success: false,
        message: "Reset code or link is invalid or has expired",
      });
    }

    let isVerified = false;
    if (otp && user.resetPasswordOtp) {
      isVerified = safeCompareHashes(user.resetPasswordOtp, hashResetValue(String(otp).trim()));
    } else if (token && user.resetPasswordToken) {
      isVerified = safeCompareHashes(user.resetPasswordToken, hashResetValue(String(token).trim()));
    }

    if (!isVerified) {
      return res.json({
        success: false,
        message: "Invalid verification code or reset token",
      });
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    user.resetPasswordOtp = null;
    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;
    await user.save();

    res.json({
      success: true,
      message: "Password reset successful! You can now sign in with your new password.",
    });
  } catch (error) {
    console.error("Reset password error:", error);
    res.json({ success: false, message: "Error resetting password" });
  }
};

// Get user profile
const getUserProfile = async (req, res) => {
  const userId = req.userId || req.body.userId;
  try {
    const user = await userModel.findById(userId).select("name email avatar authProvider");
    if (!user) {
      return res.json({ success: false, message: "User not found" });
    }
    res.json({ success: true, user });
  } catch (error) {
    console.error("Get profile error:", error);
    res.json({ success: false, message: "Error fetching profile" });
  }
};

// Toggle food item in user's favorites
const toggleFavorite = async (req, res) => {
  const userId = req.userId || req.body.userId;
  const { foodId } = req.body;
  if (!foodId) {
    return res.json({ success: false, message: "Food ID is required" });
  }
  try {
    const user = await userModel.findById(userId);
    if (!user) {
      return res.json({ success: false, message: "User not found" });
    }
    const favorites = user.favorites || [];
    const index = favorites.indexOf(String(foodId));
    let isFavorite = false;
    if (index > -1) {
      favorites.splice(index, 1);
      isFavorite = false;
    } else {
      favorites.push(String(foodId));
      isFavorite = true;
    }
    user.favorites = favorites;
    await user.save();
    res.json({ success: true, favorites: user.favorites, isFavorite, message: isFavorite ? "Added to favorites ❤️" : "Removed from favorites" });
  } catch (error) {
    console.error("Toggle favorite error:", error);
    res.json({ success: false, message: "Error updating favorites" });
  }
};

// Get user's favorites
const getFavorites = async (req, res) => {
  const userId = req.userId || req.body.userId;
  try {
    const user = await userModel.findById(userId);
    if (!user) {
      return res.json({ success: false, message: "User not found" });
    }
    res.json({ success: true, favorites: user.favorites || [] });
  } catch (error) {
    console.error("Get favorites error:", error);
    res.json({ success: false, message: "Error fetching favorites" });
  }
};

// Get user's saved addresses
const getAddresses = async (req, res) => {
  const userId = req.userId || req.body.userId;
  try {
    const user = await userModel.findById(userId);
    if (!user) {
      return res.json({ success: false, message: "User not found" });
    }
    res.json({ success: true, addresses: user.addresses || [] });
  } catch (error) {
    console.error("Get addresses error:", error);
    res.json({ success: false, message: "Error fetching addresses" });
  }
};

// Save new address or update existing
const saveAddress = async (req, res) => {
  const userId = req.userId || req.body.userId;
  const addressData = req.body.address;
  if (!addressData || !addressData.street || !addressData.city || !addressData.phone) {
    return res.json({ success: false, message: "Please fill all required address fields" });
  }
  try {
    const user = await userModel.findById(userId);
    if (!user) {
      return res.json({ success: false, message: "User not found" });
    }
    user.addresses = user.addresses || [];

    const existingIndex = user.addresses.findIndex(
      (a) => (addressData._id && String(a._id) === String(addressData._id)) ||
             (a.street === addressData.street && a.zipcode === addressData.zipcode)
    );

    if (existingIndex > -1) {
      const current = user.addresses[existingIndex].toObject ? user.addresses[existingIndex].toObject() : user.addresses[existingIndex];
      user.addresses[existingIndex] = { ...current, ...addressData };
    } else {
      user.addresses.push(addressData);
    }

    await user.save();
    res.json({ success: true, message: "Address saved successfully! 🏠", addresses: user.addresses });
  } catch (error) {
    console.error("Save address error:", error);
    res.json({ success: false, message: "Error saving address" });
  }
};

// Delete address
const deleteAddress = async (req, res) => {
  const userId = req.userId || req.body.userId;
  const { addressId } = req.body;
  try {
    const user = await userModel.findById(userId);
    if (!user) {
      return res.json({ success: false, message: "User not found" });
    }
    user.addresses = (user.addresses || []).filter((a) => String(a._id) !== String(addressId));
    await user.save();
    res.json({ success: true, message: "Address deleted", addresses: user.addresses });
  } catch (error) {
    console.error("Delete address error:", error);
    res.json({ success: false, message: "Error deleting address" });
  }
};

export {
  getAuthConfig,
  loginUser,
  registerUser,
  googleAuth,
  forgotPassword,
  verifyResetCode,
  resetPassword,
  getUserProfile,
  toggleFavorite,
  getFavorites,
  getAddresses,
  saveAddress,
  deleteAddress,
};