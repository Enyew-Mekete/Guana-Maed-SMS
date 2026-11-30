import bcrypt from 'bcryptjs';
import {Router} from 'express';
import {addAuditLog, getDb, persist, uid} from '../db/store.ts';
import {
  type AuthedRequest,
  parseClientMeta,
  requireAuth,
  signJwt,
  verifyJwt,
} from '../middleware/auth.ts';
import {pushAlert} from '../services/inventoryService.ts';
import {
  issueOtp,
  validatePasswordAgainstPolicy,
  verifyOtpCode,
} from '../utils/otp.ts';
import {sanitizeUser} from './shared.ts';

export const authRouter = Router();

authRouter.post('/login', async (req, res) => {
  const {identifier, password} = req.body as {
    identifier?: string;
    password?: string;
  };
  if (!identifier || !password) {
    res.status(400).json({error: 'Username/Email and password are required'});
    return;
  }

  const db = getDb();
  const meta = parseClientMeta(req);
  const normalized = identifier.trim().toLowerCase();
  const user = db.users.find(
    (u) =>
      !u.deletedAt &&
      (u.username.toLowerCase() === normalized ||
        u.email.toLowerCase() === normalized)
  );

  if (!user) {
    addAuditLog({
      eventName: 'Failed Login Attempt',
      description: `Unknown account login attempt for "${identifier}".`,
      actorId: 'anonymous',
      actorName: identifier,
      action: 'Login Failed',
      impactedEntity: identifier,
      module: 'Auth',
      ...meta,
    });
    res.status(401).json({error: 'Invalid credentials'});
    return;
  }

  if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
    addAuditLog({
      eventName: 'Blocked Login (Account Locked)',
      description: `Blocked login attempt for locked user ${user.fullName} (@${user.username}).`,
      actorId: user.id,
      actorName: user.fullName,
      action: 'Login Blocked (Locked)',
      impactedEntity: user.username,
      module: 'Auth',
      ...meta,
    });
    res.status(423).json({
      error: `Account temporarily locked due to repeated failed attempts. Try again after ${new Date(user.lockedUntil).toLocaleTimeString()}.`,
    });
    return;
  }

  if (user.status === 'DISABLED') {
    addAuditLog({
      eventName: 'Blocked Login (Account Disabled)',
      description: `Blocked login attempt for disabled user ${user.fullName} (@${user.username}).`,
      actorId: user.id,
      actorName: user.fullName,
      action: 'Login Blocked (Disabled)',
      impactedEntity: user.username,
      module: 'Auth',
      ...meta,
    });
    res.status(403).json({error: 'This user account has been disabled by an administrator.'});
    return;
  }

  const match = bcrypt.compareSync(password, user.passwordHash || '');
  if (!match) {
    user.failedAttempts = (user.failedAttempts || 0) + 1;
    const maxAttempts = db.config.security.maxLoginAttempts || 5;
    if (user.failedAttempts >= maxAttempts) {
      user.status = 'LOCKED';
      user.lockedUntil = new Date(
        Date.now() + (db.config.security.lockoutMinutes || 15) * 60000
      ).toISOString();
    }
    db.deviceSessions.unshift({
      id: uid('dev'),
      userId: user.id,
      username: user.username,
      ipAddress: meta.ipAddress,
      device: meta.deviceInfo,
      browser: meta.browserInfo,
      location: meta.location,
      status: 'FAILED',
      loginAt: new Date().toISOString(),
    });
    if (db.config.notifications?.failedLoginAlerts !== false) {
      pushAlert({
        type: 'FAILED_LOGIN',
        severity: user.failedAttempts >= maxAttempts ? 'CRITICAL' : 'WARNING',
        title: `Failed Login Alert: ${user.username}`,
        message: `${user.failedAttempts} consecutive failed login attempt(s) from ${meta.ipAddress} (${meta.browserInfo}).`,
        branchId: user.branchId,
      });
    }
    addAuditLog({
      eventName: 'Failed Login Attempt',
      description: `Invalid password entered for user ${user.username} (Attempt #${user.failedAttempts}).`,
      actorId: user.id,
      actorName: user.fullName,
      action: 'Login Failed',
      impactedEntity: user.username,
      module: 'Auth',
      ...meta,
    });
    persist();
    res.status(401).json({error: 'Invalid credentials'});
    return;
  }

  user.failedAttempts = 0;
  user.lockedUntil = null;
  if (user.status === 'LOCKED') user.status = 'ACTIVE';

  const expiryDays = db.config.security.passwordPolicy.expiryDays || 90;
  const ageDays =
    (Date.now() - new Date(user.passwordUpdatedAt).getTime()) / 86400000;
  if (ageDays > expiryDays && db.config.notifications?.passwordExpiryAlerts !== false) {
    pushAlert({
      type: 'PASSWORD_EXPIRY',
      severity: 'WARNING',
      title: `Password Expiry Alert: ${user.fullName}`,
      message: `Password is ${Math.floor(ageDays)} days old (policy: ${expiryDays} days). Please update password.`,
      branchId: user.branchId,
    });
  }

  const requiresOtp =
    db.config.security.globalOtpEnabled ||
    db.config.security.twoFactorEnforced ||
    user.otpEnabled;

  if (requiresOtp) {
    const role = db.roles.find((r) => r.id === user.roleId && !r.deletedAt);
    const expiryMinutes = Math.max(
      1,
      Number(role?.otpExpirationMinutes || db.config.security.otpExpirationMinutes || 5)
    );
    const otpInfo = await issueOtp({
      userId: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      expiryMinutes,
    });
    const otpToken = signJwt(
      {
        userId: user.id,
        username: user.username,
        roleId: user.roleId,
        type: 'otp_pending',
      },
      Math.max(1, Math.ceil(expiryMinutes / 60))
    );
    db.deviceSessions.unshift({
      id: uid('dev'),
      userId: user.id,
      username: user.username,
      ipAddress: meta.ipAddress,
      device: meta.deviceInfo,
      browser: meta.browserInfo,
      location: meta.location,
      status: 'OTP_PENDING',
      loginAt: new Date().toISOString(),
    });
    addAuditLog({
      eventName: 'Login OTP Issued',
      description: `Issued 2FA login OTP for ${user.fullName} (@${user.username}) via ${otpInfo.deliveredChannels.join(' + ') || 'configured channels'}.`,
      actorId: user.id,
      actorName: user.fullName,
      action: 'OTP Dispatched',
      impactedEntity: user.username,
      module: 'Auth',
      ...meta,
    });
    persist();
    res.json({
      otpRequired: true,
      otpToken,
      emailDestination: otpInfo.emailDestination,
      phoneDestination: otpInfo.phoneDestination,
      deliveredChannels: otpInfo.deliveredChannels,
      expiresInMinutes: otpInfo.expiresInMinutes,
    });
    return;
  }

  user.lastLogin = new Date().toISOString();
  db.deviceSessions.unshift({
    id: uid('dev'),
    userId: user.id,
    username: user.username,
    ipAddress: meta.ipAddress,
    device: meta.deviceInfo,
    browser: meta.browserInfo,
    location: meta.location,
    status: 'SUCCESS',
    loginAt: user.lastLogin,
  });
  addAuditLog({
    eventName: 'User Login',
    description: `${user.fullName} (@${user.username}) signed in successfully.`,
    actorId: user.id,
    actorName: user.fullName,
    action: 'User Sign-In',
    impactedEntity: user.username,
    module: 'Auth',
    ...meta,
  });
  persist();

  const token = signJwt(
    {
      userId: user.id,
      username: user.username,
      roleId: user.roleId,
      type: 'session',
    },
    db.config.security.jwtExpirationHours || 12
  );
  res.json({
    otpRequired: false,
    token,
    user: sanitizeUser(user),
  });
});

authRouter.post('/verify-otp', (req, res) => {
  const {otpToken, code} = req.body as {otpToken?: string; code?: string};
  if (!otpToken || !code) {
    res.status(400).json({error: 'OTP token and verification code are required'});
    return;
  }
  try {
    const decoded = verifyJwt(otpToken);
    if (decoded.type !== 'otp_pending') {
      res.status(400).json({error: 'Invalid OTP session token'});
      return;
    }
    const db = getDb();
    const meta = parseClientMeta(req);
    const user = db.users.find((u) => u.id === decoded.userId && !u.deletedAt);
    const valid = verifyOtpCode(decoded.userId, code);
    if (!valid) {
      addAuditLog({
        eventName: 'Failed OTP Verification',
        description: `Invalid or expired OTP code entered for ${user?.fullName || decoded.username} (@${decoded.username}).`,
        actorId: user?.id || decoded.userId,
        actorName: user?.fullName || decoded.username,
        action: 'OTP Verification Failed',
        impactedEntity: decoded.username,
        module: 'Auth',
        ...meta,
      });
      res.status(401).json({error: 'Invalid or expired OTP verification code'});
      return;
    }
    if (!user) {
      res.status(404).json({error: 'User not found'});
      return;
    }
    user.lastLogin = new Date().toISOString();
    db.deviceSessions.unshift({
      id: uid('dev'),
      userId: user.id,
      username: user.username,
      ipAddress: meta.ipAddress,
      device: meta.deviceInfo,
      browser: meta.browserInfo,
      location: meta.location,
      status: 'SUCCESS',
      loginAt: user.lastLogin,
    });
    addAuditLog({
      eventName: 'User Login (OTP Verified)',
      description: `${user.fullName} (@${user.username}) verified OTP code and signed in.`,
      actorId: user.id,
      actorName: user.fullName,
      action: 'OTP Login Verified',
      impactedEntity: user.username,
      module: 'Auth',
      ...meta,
    });
    persist();

    const token = signJwt(
      {
        userId: user.id,
        username: user.username,
        roleId: user.roleId,
        type: 'session',
      },
      db.config.security.jwtExpirationHours || 12
    );
    res.json({token, user: sanitizeUser(user)});
  } catch {
    addAuditLog({
      eventName: 'Expired OTP Session',
      description: 'Attempted OTP verification using an invalid or expired OTP session token.',
      actorId: 'anonymous',
      actorName: 'Unverified Session',
      action: 'OTP Session Expired',
      impactedEntity: 'OTP Session',
      module: 'Auth',
      ...parseClientMeta(req),
    });
    res.status(401).json({error: 'OTP verification session expired'});
  }
});

authRouter.post('/resend-otp', async (req, res) => {
  const {otpToken} = req.body as {otpToken?: string};
  if (!otpToken) {
    res.status(400).json({error: 'OTP token required'});
    return;
  }
  try {
    const decoded = verifyJwt(otpToken);
    const db = getDb();
    const user = db.users.find((u) => u.id === decoded.userId && !u.deletedAt);
    if (!user) {
      res.status(404).json({error: 'User not found'});
      return;
    }
    const role = db.roles.find((r) => r.id === user.roleId && !r.deletedAt);
    const expiryMinutes = Math.max(
      1,
      Number(role?.otpExpirationMinutes || db.config.security.otpExpirationMinutes || 5)
    );
    const otpInfo = await issueOtp({
      userId: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      expiryMinutes,
    });
    addAuditLog({
      eventName: 'Login OTP Resent',
      description: `Resent login OTP code for ${user.fullName} (@${user.username}) via ${otpInfo.deliveredChannels.join(' + ') || 'configured channels'}.`,
      actorId: user.id,
      actorName: user.fullName,
      action: 'OTP Resent',
      impactedEntity: user.username,
      module: 'Auth',
      ...parseClientMeta(req),
    });
    res.json({
      emailDestination: otpInfo.emailDestination,
      phoneDestination: otpInfo.phoneDestination,
      deliveredChannels: otpInfo.deliveredChannels,
      expiresInMinutes: otpInfo.expiresInMinutes,
    });
  } catch {
    res.status(401).json({error: 'OTP token expired'});
  }
});

authRouter.get('/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({user: req.authUser});
});

authRouter.post('/logout', requireAuth, (req: AuthedRequest, res) => {
  const meta = parseClientMeta(req);
  addAuditLog({
    eventName: 'User Logout',
    description: `${req.authUser!.fullName} (@${req.authUser!.username}) signed out.`,
    actorId: req.authUser!.id,
    actorName: req.authUser!.fullName,
    action: 'User Sign-Out',
    impactedEntity: req.authUser!.username,
    module: 'Auth',
    ...meta,
  });
  res.json({success: true});
});

authRouter.post('/change-password', requireAuth, (req: AuthedRequest, res) => {
  const {oldPassword, newPassword, confirmPassword} = req.body as {
    oldPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  };
  if (!newPassword || !confirmPassword) {
    res.status(400).json({error: 'New password and confirmation are required'});
    return;
  }
  if (newPassword !== confirmPassword) {
    res.status(400).json({error: 'New password and confirm password do not match'});
    return;
  }
  const policyError = validatePasswordAgainstPolicy(newPassword);
  if (policyError) {
    res.status(400).json({error: policyError});
    return;
  }

  const db = getDb();
  const user = db.users.find((u) => u.id === req.authUser!.id && !u.deletedAt);
  if (!user) {
    res.status(404).json({error: 'User not found'});
    return;
  }

  if (!user.mustChangePassword) {
    if (!oldPassword || !bcrypt.compareSync(oldPassword, user.passwordHash || '')) {
      res.status(400).json({error: 'Current password is incorrect'});
      return;
    }
  }

  user.passwordHash = bcrypt.hashSync(newPassword, 10);
  user.mustChangePassword = false;
  user.passwordUpdatedAt = new Date().toISOString();
  const meta = parseClientMeta(req);
  addAuditLog({
    eventName: 'Password Changed',
    description: `${user.fullName} (@${user.username}) changed their account password.`,
    actorId: user.id,
    actorName: user.fullName,
    action: 'Self Password Change',
    impactedEntity: user.username,
    module: 'Auth',
    ...meta,
  });
  persist();
  res.json({success: true, user: sanitizeUser(user)});
});
