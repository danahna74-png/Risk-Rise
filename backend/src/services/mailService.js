'use strict';
/**
 * mailService — outbound email via Nodemailer.
 *
 * When SMTP_HOST is not configured the transport falls back to Nodemailer's
 * JSON transport: nothing is sent, the message is logged, and in development
 * the reset link is printed to the console so the flow stays testable. That
 * fallback is refused in production, where a silently undelivered password
 * reset would be worse than an outright error.
 */
const nodemailer = require('nodemailer');
const env = require('../config/env');

let transporter = null;
let mode = 'none';

function getTransport() {
  if (transporter) return transporter;

  if (env.SMTP_ENABLED) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,                       // true for 465, false for 587 (STARTTLS)
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      tls: { rejectUnauthorized: env.SMTP_TLS_REJECT_UNAUTHORIZED },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000
    });
    mode = 'smtp';
  } else {
    if (env.NODE_ENV === 'production') {
      throw new Error('SMTP is not configured (SMTP_HOST). Refusing to pretend an email was sent in production.');
    }
    transporter = nodemailer.createTransport({ jsonTransport: true });
    mode = 'json';
  }
  return transporter;
}

/** Verify the SMTP connection at boot so misconfiguration surfaces early. */
async function verifyConnection() {
  if (!env.SMTP_ENABLED) return { ok: false, mode: 'json', reason: 'SMTP_HOST not set' };
  try {
    await getTransport().verify();
    return { ok: true, mode: 'smtp' };
  } catch (err) {
    return { ok: false, mode: 'smtp', reason: err.message };
  }
}

const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* ------------------------------------------------------------ templates -- */

const BRAND_BG = '#0b1020';
const CARD_BG = '#141b31';
const ACCENT = '#2fd9e6';

function shell(inner, lang) {
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const foot = lang === 'ar'
    ? '«المخاطر والصعود» منصّة تعليمية لمحاكاة الاستثمار. جميع الأرصدة والأسعار افتراضية، ولا شيء فيها نصيحة مالية.'
    : 'Risk &amp; Rise is an educational investment simulation. All balances and prices are virtual and nothing in it is financial advice.';
  return `<!doctype html><html lang="${lang}" dir="${dir}"><body style="margin:0;padding:24px;background:${BRAND_BG};font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:520px;background:${CARD_BG};border:1px solid rgba(150,170,220,.18);border-radius:18px;padding:28px" cellpadding="0" cellspacing="0"><tr><td dir="${dir}" style="color:#f3f5fc">
<div style="font-size:20px;font-weight:700;letter-spacing:-.3px;margin-bottom:4px">Risk <span style="color:${ACCENT}">&amp;</span> Rise</div>
<div style="font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#7a87a6;margin-bottom:20px">Educational investment simulation</div>
${inner}
<div style="margin-top:26px;padding-top:16px;border-top:1px solid rgba(150,170,220,.18);color:#7a87a6;font-size:11px;line-height:1.6">${foot}</div>
</td></tr></table></td></tr></table></body></html>`;
}

function resetTemplate({ name, link, ttlMinutes, lang }) {
  if (lang === 'ar') {
    const inner = `
<div style="font-size:17px;font-weight:600;margin-bottom:10px">إعادة تعيين كلمة المرور</div>
<p style="color:#a6b0c9;font-size:14px;line-height:1.7;margin:0 0 18px">مرحباً ${esc(name || '')}، وصلنا طلب لإعادة تعيين كلمة مرور حسابك في «المخاطر والصعود». اضغط الزر أدناه لاختيار كلمة مرور جديدة.</p>
<a href="${esc(link)}" style="display:inline-block;background:linear-gradient(120deg,#6fe9f2,#2fd9e6);color:#04121c;text-decoration:none;font-weight:700;font-size:15px;padding:13px 22px;border-radius:14px">تعيين كلمة مرور جديدة</a>
<p style="color:#a6b0c9;font-size:13px;line-height:1.7;margin:18px 0 0">ينتهي هذا الرابط خلال ${ttlMinutes} دقيقة ويمكن استخدامه مرة واحدة فقط.</p>
<p style="color:#a6b0c9;font-size:13px;line-height:1.7;margin:10px 0 0">إن لم تطلب ذلك، فتجاهل هذه الرسالة — لن يتغيّر شيء في حسابك.</p>
<p style="color:#7a87a6;font-size:11px;line-height:1.6;margin:16px 0 0;word-break:break-all">أو انسخ هذا الرابط: ${esc(link)}</p>`;
    return {
      subject: 'إعادة تعيين كلمة مرور «المخاطر والصعود»',
      html: shell(inner, 'ar'),
      text: `إعادة تعيين كلمة المرور\n\nافتح هذا الرابط لاختيار كلمة مرور جديدة:\n${link}\n\nينتهي الرابط خلال ${ttlMinutes} دقيقة ويُستخدم مرة واحدة.\nإن لم تطلب ذلك فتجاهل الرسالة.`
    };
  }
  const inner = `
<div style="font-size:17px;font-weight:600;margin-bottom:10px">Reset your password</div>
<p style="color:#a6b0c9;font-size:14px;line-height:1.7;margin:0 0 18px">Hi ${esc(name || 'there')}, we received a request to reset the password for your Risk &amp; Rise account. Use the button below to choose a new one.</p>
<a href="${esc(link)}" style="display:inline-block;background:linear-gradient(120deg,#6fe9f2,#2fd9e6);color:#04121c;text-decoration:none;font-weight:700;font-size:15px;padding:13px 22px;border-radius:14px">Choose a new password</a>
<p style="color:#a6b0c9;font-size:13px;line-height:1.7;margin:18px 0 0">This link expires in ${ttlMinutes} minutes and can be used once.</p>
<p style="color:#a6b0c9;font-size:13px;line-height:1.7;margin:10px 0 0">If you didn’t ask for this, you can ignore this email — nothing about your account will change.</p>
<p style="color:#7a87a6;font-size:11px;line-height:1.6;margin:16px 0 0;word-break:break-all">Or paste this link into your browser: ${esc(link)}</p>`;
  return {
    subject: 'Reset your Risk & Rise password',
    html: shell(inner, 'en'),
    text: `Reset your password\n\nOpen this link to choose a new password:\n${link}\n\nThe link expires in ${ttlMinutes} minutes and can be used once.\nIf you didn't ask for this, ignore this email.`
  };
}

/**
 * Sent when someone requests a reset for an account that signs in with Google
 * or Apple and has no password. This keeps the response identical for every
 * address (no account enumeration) while still telling the real owner what to do.
 */
function oauthOnlyTemplate({ name, provider, lang }) {
  const label = provider === 'apple' ? 'Apple' : 'Google';
  if (lang === 'ar') {
    const inner = `
<div style="font-size:17px;font-weight:600;margin-bottom:10px">طلب إعادة تعيين كلمة المرور</div>
<p style="color:#a6b0c9;font-size:14px;line-height:1.7;margin:0 0 12px">مرحباً ${esc(name || '')}، وصلنا طلب لإعادة تعيين كلمة المرور، لكن حسابك يسجّل الدخول عبر <b style="color:#f3f5fc">${label}</b> ولا توجد له كلمة مرور.</p>
<p style="color:#a6b0c9;font-size:14px;line-height:1.7;margin:0">استخدم زر «المتابعة عبر ${label}» في شاشة تسجيل الدخول.</p>`;
    return { subject: 'طلب إعادة تعيين كلمة المرور — «المخاطر والصعود»', html: shell(inner, 'ar'),
      text: `حسابك يسجّل الدخول عبر ${label} ولا توجد له كلمة مرور. استخدم زر «المتابعة عبر ${label}».` };
  }
  const inner = `
<div style="font-size:17px;font-weight:600;margin-bottom:10px">Password reset requested</div>
<p style="color:#a6b0c9;font-size:14px;line-height:1.7;margin:0 0 12px">Hi ${esc(name || 'there')}, someone asked to reset the password for this address — but your Risk &amp; Rise account signs in with <b style="color:#f3f5fc">${label}</b> and doesn’t have a password.</p>
<p style="color:#a6b0c9;font-size:14px;line-height:1.7;margin:0">Use the “Continue with ${label}” button on the sign-in screen instead.</p>`;
  return { subject: 'Password reset requested — Risk & Rise', html: shell(inner, 'en'),
    text: `Your Risk & Rise account signs in with ${label} and has no password. Use "Continue with ${label}" on the sign-in screen.` };
}

/** Confirmation after a successful reset — the tripwire if it wasn't the owner. */
function resetConfirmedTemplate({ name, lang }) {
  if (lang === 'ar') {
    const inner = `
<div style="font-size:17px;font-weight:600;margin-bottom:10px">تم تغيير كلمة المرور</div>
<p style="color:#a6b0c9;font-size:14px;line-height:1.7;margin:0 0 12px">مرحباً ${esc(name || '')}، تم تغيير كلمة مرور حسابك للتو، وتم إنهاء جميع الجلسات السابقة.</p>
<p style="color:#a6b0c9;font-size:14px;line-height:1.7;margin:0">إن لم تكن أنت من قام بذلك، فأعد تعيين كلمة المرور فوراً.</p>`;
    return { subject: 'تم تغيير كلمة مرور «المخاطر والصعود»', html: shell(inner, 'ar'),
      text: 'تم تغيير كلمة مرور حسابك وتم إنهاء الجلسات السابقة. إن لم تكن أنت، فأعد التعيين فوراً.' };
  }
  const inner = `
<div style="font-size:17px;font-weight:600;margin-bottom:10px">Your password was changed</div>
<p style="color:#a6b0c9;font-size:14px;line-height:1.7;margin:0 0 12px">Hi ${esc(name || 'there')}, the password on your Risk &amp; Rise account was just changed and every existing session was signed out.</p>
<p style="color:#a6b0c9;font-size:14px;line-height:1.7;margin:0">If this wasn’t you, reset your password immediately.</p>`;
  return { subject: 'Your Risk & Rise password was changed', html: shell(inner, 'en'),
    text: 'Your password was changed and all existing sessions were signed out. If this was not you, reset it immediately.' };
}

/* --------------------------------------------------------------- send ---- */

async function send({ to, subject, html, text }) {
  const info = await getTransport().sendMail({ from: env.MAIL_FROM, to, subject, html, text });
  if (mode === 'json') {
    // eslint-disable-next-line no-console
    console.log(`[mail] (no SMTP configured — not sent) to=${to} subject="${subject}"`);
  } else {
    // eslint-disable-next-line no-console
    console.log(`[mail] sent to=${to} subject="${subject}" id=${info.messageId}`);
  }
  return { ...info, mode };
}

const sendPasswordReset = (to, opts) => send({ to, ...resetTemplate(opts) });
const sendOauthOnlyNotice = (to, opts) => send({ to, ...oauthOnlyTemplate(opts) });
const sendResetConfirmed = (to, opts) => send({ to, ...resetConfirmedTemplate(opts) });

module.exports = {
  send, sendPasswordReset, sendOauthOnlyNotice, sendResetConfirmed,
  verifyConnection, getMode: () => mode,
  templates: { resetTemplate, oauthOnlyTemplate, resetConfirmedTemplate }
};
