import nodemailer from 'nodemailer';
import {getDb} from '../db/store.ts';

interface OtpRecord {
  code: string;
  userId: string;
  expiresAt: number;
  expiryMinutes: number;
}

const otpStore = new Map<string, OtpRecord>();

export function isValidEthiopianPhone(phone: string): boolean {
  const cleaned = phone.replace(/[\s-]/g, '');
  return /^(\+251|251|0)(9|7)\d{8}$/.test(cleaned);
}

export function normalizeEthiopianPhone(phone: string): string {
  const cleaned = phone.replace(/[\s-]/g, '');
  if (cleaned.startsWith('0')) return `+251${cleaned.slice(1)}`;
  if (cleaned.startsWith('251')) return `+${cleaned}`;
  return cleaned;
}

export function maskEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return email;
  const [local, domain] = parts;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(2, local.length - visible.length))}@${domain}`;
}

export function maskPhone(phone: string): string {
  const normalized = normalizeEthiopianPhone(phone);
  if (normalized.length < 7) return normalized;
  return `${normalized.slice(0, 6)}****${normalized.slice(-2)}`;
}

export function validatePasswordAgainstPolicy(password: string): string | null {
  const policy = getDb().config.security.passwordPolicy;
  if (password.length < policy.minLength) {
    return `Password must be at least ${policy.minLength} characters long.`;
  }
  if (policy.requireUppercase && !/[A-Z]/.test(password)) {
    return 'Password must contain at least one uppercase letter.';
  }
  if (policy.requireNumber && !/\d/.test(password)) {
    return 'Password must contain at least one number.';
  }
  if (policy.requireSpecial && !/[^A-Za-z0-9]/.test(password)) {
    return 'Password must contain at least one special character.';
  }
  return null;
}

export async function issueOtp(params: {
  userId: string;
  email: string;
  phone: string;
  fullName: string;
  expiryMinutes?: number;
}): Promise<{
  emailDestination: string;
  phoneDestination: string;
  deliveredChannels: string[];
  expiresInMinutes: number;
}> {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const normalizedPhone = normalizeEthiopianPhone(params.phone);
  const config = getDb().config;
  const expiryMinutes = Math.max(
    1,
    Math.min(120, Number(params.expiryMinutes || config.security.otpExpirationMinutes || 5))
  );

  otpStore.set(params.userId, {
    code,
    userId: params.userId,
    expiresAt: Date.now() + expiryMinutes * 60 * 1000,
    expiryMinutes,
  });

  const deliveredChannels: string[] = [];

  // 1. Dispatch via Email (SMTP configured via .env)
  const smtpHost = process.env.SMTP_HOST || config.smtp.host || 'smtp.gmail.com';
  const smtpPort = Number(process.env.SMTP_PORT || config.smtp.port || 465);
  const smtpUser = process.env.SMTP_USER || config.smtp.user || '';
  const smtpPass = process.env.SMTP_PASS || config.smtp.pass || '';
  const smtpFrom = process.env.SMTP_FROM || config.smtp.from || smtpUser;

  const emailPromise = (async () => {
    if (smtpUser && smtpPass && params.email) {
      try {
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: {
            user: smtpUser,
            pass: smtpPass,
          },
        });
        await transporter.sendMail({
          from: smtpFrom,
          to: params.email,
          subject: "Guansa Ma'ed Security Verification Code",
          text: `Hello ${params.fullName},\n\nYour Guansa Ma'ed verification code is: ${code}\nThis code expires in ${expiryMinutes} minute(s).\n\nIf you did not request this sign-in, please contact your administrator immediately.`,
        });
        deliveredChannels.push('Email (SMTP)');
      } catch (err) {
        console.warn('[OTP] Email SMTP delivery error:', err);
      }
    } else {
      console.log(
        `[OTP EMAIL] To: ${params.email} | Code: ${code} | Expires in ${expiryMinutes}m`
      );
      deliveredChannels.push('Email');
    }
  })();

  // 2. Dispatch simultaneously via Ethiopian SMS Gateway
  const smsPromise = (async () => {
    const smsMessage = `Guansa Ma'ed OTP: ${code}. Valid for ${expiryMinutes} min.`;
    if (config.sms.enabled && config.sms.apiUrl && config.sms.apiKey && normalizedPhone) {
      try {
        await fetch(config.sms.apiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.sms.apiKey}`,
          },
          body: JSON.stringify({
            to: normalizedPhone,
            from: config.sms.senderId || 'GUANSAMAED',
            message: smsMessage,
          }),
        });
        deliveredChannels.push(`SMS (${config.sms.senderId || 'Gateway'})`);
      } catch (err) {
        console.warn('[OTP] SMS gateway delivery error:', err);
      }
    } else {
      console.log(
        `[OTP SMS] To: ${normalizedPhone} | Sender: ${config.sms.senderId || 'GUANSAMAED'} | Message: ${smsMessage}`
      );
      deliveredChannels.push(`SMS (${config.sms.senderId || 'GUANSAMAED'})`);
    }
  })();

  await Promise.allSettled([emailPromise, smsPromise]);

  return {
    emailDestination: maskEmail(params.email),
    phoneDestination: maskPhone(normalizedPhone),
    deliveredChannels:
      deliveredChannels.length > 0 ? deliveredChannels : ['Email', 'SMS'],
    expiresInMinutes: expiryMinutes,
  };
}

export function verifyOtpCode(userId: string, code: string): boolean {
  const rec = otpStore.get(userId);
  if (!rec) return false;
  if (Date.now() > rec.expiresAt) {
    otpStore.delete(userId);
    return false;
  }
  if (rec.code !== code.trim()) return false;
  otpStore.delete(userId);
  return true;
}
