import nodemailer, { type Transporter } from "nodemailer";
import { config } from "../config";

/** True when the server can actually deliver email (Resend or SMTP such as Gmail). */
export const emailConfigured = () => Boolean(config.resendKey || (config.smtpUser && config.smtpPass));

/** Hides most of an address, so logs show which email it was without storing it. */
const mask = (email: string) => email.replace(/^(.{0,2}).*@/, "$1***@");

let smtp: Transporter | null = null;

/**
 * Sends an email via Resend if RESEND_API_KEY is set, otherwise via SMTP (e.g. Gmail) if
 * SMTP_USER/SMTP_PASS are set. With neither (development), the email is printed to the server log.
 */
export async function sendEmail(to: string, subject: string, text: string) {
  if (config.resendKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.emailFrom, to, subject, text }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text().catch(() => "")}`);
    console.log(`[email] "${subject}" to ${mask(to)} accepted by Resend`);
    return;
  }
  if (config.smtpUser && config.smtpPass) {
    smtp ??= nodemailer.createTransport({
      host: config.smtpHost, port: config.smtpPort, secure: config.smtpPort === 465,
      auth: { user: config.smtpUser, pass: config.smtpPass },
    });
    const info = await smtp.sendMail({ from: `LiftIQ <${config.smtpUser}>`, to, subject, text });
    // Accepted means handed over, not delivered: a wrong address bounces back to the SMTP_USER inbox later.
    console.log(`[email] "${subject}" to ${mask(to)} accepted by ${config.smtpHost}: ${info.response}`);
    return;
  }
  console.log(`\n[email] ==== NOT SENT (no email service set up) ====\nTo: ${to}\nSubject: ${subject}\n${text}\n[email] ===========================================\n`);
}
