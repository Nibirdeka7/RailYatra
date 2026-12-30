import sgMail from '@sendgrid/mail';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import {
  getBookingCancelledTemplate,
  getBookingConfirmedTemplate,
  getBookingFailedTemplate,
  getOtpTemplate,
  getWelcomeTemplate,
  type BookingTemplateData,
} from './email.templates.js';

interface EmailMessage {
  to: string;
  subject: string;
  html: string;
}

function extractSendGridError(err: unknown): { message: string; statusCode?: number } {
  if (typeof err === 'object' && err !== null) {
    const rec = err as {
      code?: unknown;
      message?: unknown;
      response?: {
        statusCode?: unknown;
        body?: { errors?: Array<{ message?: unknown; field?: unknown }> };
      };
    };
    const statusCode =
      typeof rec.response?.statusCode === 'number'
        ? rec.response.statusCode
        : typeof rec.code === 'number'
          ? rec.code
          : undefined;
    const apiErrors = rec.response?.body?.errors;
    if (Array.isArray(apiErrors) && apiErrors.length > 0) {
      const detail = apiErrors
        .map((e) => {
          const msg = typeof e.message === 'string' ? e.message : '';
          const field = typeof e.field === 'string' ? ` (${e.field})` : '';
          return `${msg}${field}`;
        })
        .filter(Boolean)
        .join('; ');
      if (detail) {
        return {
          message: `SendGrid${statusCode ? ` ${statusCode}` : ''}: ${detail}`,
          ...(statusCode !== undefined ? { statusCode } : {}),
        };
      }
    }
    if (typeof rec.message === 'string') {
      return {
        message: `SendGrid${statusCode ? ` ${statusCode}` : ''}: ${rec.message}`,
        ...(statusCode !== undefined ? { statusCode } : {}),
      };
    }
  }
  return { message: err instanceof Error ? err.message : String(err) };
}

class EmailService {
  private sendgridInitialized = false;

  private ensureSendgridConfigured(): void {
    if (!this.sendgridInitialized && env.SENDGRID_API_KEY) {
      sgMail.setApiKey(env.SENDGRID_API_KEY);
      this.sendgridInitialized = true;
    }
  }

  private async dispatch(msg: EmailMessage): Promise<{ provider: 'console' | 'sendgrid' }> {
    if (env.EMAIL_PROVIDER === 'sendgrid') {
      if (!env.SENDGRID_API_KEY || !env.MAIL_FROM) {
        throw new Error('SENDGRID_API_KEY and MAIL_FROM are required when EMAIL_PROVIDER=sendgrid');
      }
      this.ensureSendgridConfigured();
      try {
        await sgMail.send({
          to: msg.to,
          from: env.MAIL_FROM,
          subject: msg.subject,
          html: msg.html,
        });
      } catch (err) {
        const { message, statusCode } = extractSendGridError(err);
        const wrapped = new Error(message) as Error & { statusCode?: number };
        if (statusCode !== undefined) {
          wrapped.statusCode = statusCode;
        }
        throw wrapped;
      }
      logger.info({ to: msg.to, subject: msg.subject, provider: 'sendgrid' }, 'email sent');
      return { provider: 'sendgrid' };
    }

    // Development / test console adapter (never logs raw secrets in production)
    logger.info(
      { to: msg.to, subject: msg.subject, provider: 'console' },
      'email dispatched via console provider',
    );
    return { provider: 'console' };
  }

  async sendOtpEmail(email: string, otp: string, ttlMinutes: number) {
    return this.dispatch({
      to: email,
      subject: 'Your Rail Yatra verification code',
      html: getOtpTemplate(otp, ttlMinutes),
    });
  }

  async sendWelcomeEmail(email: string, firstName: string) {
    return this.dispatch({
      to: email,
      subject: 'Welcome to Rail Yatra — Email Verified',
      html: getWelcomeTemplate(firstName),
    });
  }

  async sendBookingConfirmedEmail(email: string, data: BookingTemplateData) {
    return this.dispatch({
      to: email,
      subject: `Rail Yatra Booking Confirmed${data.pnr ? ` — PNR ${data.pnr}` : ''}`,
      html: getBookingConfirmedTemplate(data),
    });
  }

  async sendBookingFailedEmail(email: string, data: BookingTemplateData) {
    return this.dispatch({
      to: email,
      subject: `Rail Yatra Booking Unsuccessful${data.pnr ? ` — PNR ${data.pnr}` : ''}`,
      html: getBookingFailedTemplate(data),
    });
  }

  async sendBookingCancelledEmail(email: string, data: BookingTemplateData) {
    return this.dispatch({
      to: email,
      subject: `Rail Yatra Booking Cancelled${data.pnr ? ` — PNR ${data.pnr}` : ''}`,
      html: getBookingCancelledTemplate(data),
    });
  }
}

export const emailService = new EmailService();
