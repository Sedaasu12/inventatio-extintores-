import { Inject, Injectable, Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { APP_ENV } from '../../config/config.module';
import type { AppEnv } from '../../config/env';

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface SentEmail extends OutgoingEmail {
  sentAt: Date;
}

/**
 * Transporte de correo. En desarrollo y pruebas usa memoria para no enviar
 * mensajes reales ni depender de SMTP; en producción exige `smtp` (S-5-3).
 */
@Injectable()
export class EmailTransportService {
  private readonly logger = new Logger(EmailTransportService.name);
  private readonly sentEmails: SentEmail[] = [];
  private transporter: Transporter | null = null;

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  async send(email: OutgoingEmail): Promise<void> {
    if (this.env.mailTransport === 'memory') {
      this.sentEmails.push({ ...email, sentAt: new Date() });
      this.logger.debug(`Correo en memoria para ${email.to}`);
      return;
    }

    const transporter = this.getTransporter();
    await transporter.sendMail({
      from: this.env.mailFrom,
      to: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
  }

  /** Solo para pruebas y diagnóstico; no se expone por HTTP. */
  getSentEmails(): readonly SentEmail[] {
    return [...this.sentEmails];
  }

  clearSentEmails(): void {
    this.sentEmails.length = 0;
  }

  private getTransporter(): Transporter {
    if (this.transporter === null) {
      if (this.env.mailHost === null) {
        throw new Error(
          'MAIL_HOST no está configurado para el transporte SMTP',
        );
      }
      this.transporter = nodemailer.createTransport({
        host: this.env.mailHost,
        port: this.env.mailPort,
        secure: this.env.mailSecure,
        auth:
          this.env.mailUser === null
            ? undefined
            : {
                user: this.env.mailUser,
                pass: this.env.mailPassword ?? '',
              },
      });
    }
    return this.transporter;
  }
}
