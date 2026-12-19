import nodemailer from 'nodemailer';
import { getDb, getAllSettings } from '../db/database.js';
import { config } from '../config.js';

export interface LowStockAlertPayload {
  itemId: number;
  orderId: number | null;
  orderNumber: string | null;
  siteId: number;
  siteName: string;
  itemTitle: string;
  productNumber: string;
  vendor: string;
  binLocation: string;
  unitOfIssue: string;
  onHandQuantity: number;
  reorderLimit: number;
  maximumQuantity: number;
  suggestedReorderQty: number;
  recipientEmail: string;
  actorName: string;
}

export interface EmailSendResult {
  alertId: number;
  recipientEmail: string;
  subject: string;
  deliveryStatus: 'sent' | 'logged_preview' | 'failed';
  errorMessage: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getSmtpConfig() {
  const settings = getAllSettings();
  return {
    orgName: settings.organization_name || 'O&P Central Logistics',
    publicBaseUrl: (settings.public_base_url || config.publicBaseUrl).replace(/\/+$/, ''),
    host: settings.smtp_host ?? config.smtp.host,
    port: Number(settings.smtp_port || config.smtp.port || 587),
    secure: (settings.smtp_secure ?? String(config.smtp.secure)) === 'true',
    user: settings.smtp_user ?? config.smtp.user,
    pass: settings.smtp_pass ?? config.smtp.pass,
    from: settings.smtp_from || config.smtp.from,
  };
}

export async function dispatchEmail(params: {
  itemId?: number | null;
  orderId?: number | null;
  siteId?: number | null;
  recipientEmail: string;
  subject: string;
  bodyText: string;
  bodyHtml: string;
}): Promise<EmailSendResult> {
  const db = getDb();
  const smtp = getSmtpConfig();

  let deliveryStatus: 'sent' | 'logged_preview' | 'failed' = 'logged_preview';
  let errorMessage = '';

  if (smtp.host && smtp.host.trim().length > 0) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host.trim(),
        port: smtp.port,
        secure: smtp.secure,
        auth:
          smtp.user && smtp.user.trim().length > 0
            ? { user: smtp.user.trim(), pass: smtp.pass }
            : undefined,
      });

      await transporter.sendMail({
        from: smtp.from,
        to: params.recipientEmail,
        subject: params.subject,
        text: params.bodyText,
        html: params.bodyHtml,
      });

      deliveryStatus = 'sent';
    } catch (err) {
      deliveryStatus = 'failed';
      errorMessage = err instanceof Error ? err.message : String(err);
      console.error('[EmailService] SMTP delivery failed:', errorMessage);
    }
  } else {
    // No external SMTP server configured yet — log cleanly into the built-in Outbox preview
    deliveryStatus = 'logged_preview';
    errorMessage = 'SMTP not configured (stored in Alert Outbox preview)';
  }

  const res = db
    .prepare(
      `INSERT INTO email_alerts (
         item_id, order_id, site_id, recipient_email, subject,
         body_text, body_html, delivery_status, error_message
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.itemId ?? null,
      params.orderId ?? null,
      params.siteId ?? null,
      params.recipientEmail,
      params.subject,
      params.bodyText,
      params.bodyHtml,
      deliveryStatus,
      errorMessage
    );

  return {
    alertId: Number(res.lastInsertRowid),
    recipientEmail: params.recipientEmail,
    subject: params.subject,
    deliveryStatus,
    errorMessage,
  };
}

export async function sendLowStockAlert(payload: LowStockAlertPayload): Promise<EmailSendResult> {
  const smtp = getSmtpConfig();
  const isOut = payload.onHandQuantity <= 0;
  const severity = isOut ? 'OUT OF STOCK ALERT' : 'LOW STOCK ALERT';
  const subject = `[${severity}] ${payload.itemTitle} (${payload.onHandQuantity} / ${payload.reorderLimit} ${payload.unitOfIssue}) — ${payload.siteName}`;
  const approvalUrl = payload.orderId
    ? `${smtp.publicBaseUrl}/orders?orderId=${payload.orderId}`
    : `${smtp.publicBaseUrl}/orders`;

  const bodyText = [
    `${smtp.orgName} — ${severity}`,
    `================================================`,
    `Item:            ${payload.itemTitle}`,
    `Product Number:  ${payload.productNumber}`,
    `Site:            ${payload.siteName}`,
    `Bin Location:    ${payload.binLocation}`,
    `Vendor:          ${payload.vendor}`,
    `On-Hand Qty:     ${payload.onHandQuantity} ${payload.unitOfIssue}`,
    `Par Limit:       ${payload.reorderLimit} ${payload.unitOfIssue}`,
    `Max Stock:       ${payload.maximumQuantity} ${payload.unitOfIssue}`,
    `Suggested Order: ${payload.suggestedReorderQty} ${payload.unitOfIssue}`,
    `Updated By:      ${payload.actorName}`,
    payload.orderNumber ? `Order Queued:    ${payload.orderNumber} (Pending Approval)` : '',
    ``,
    `Review & Approve/Disapprove Order:`,
    approvalUrl,
    ``,
    `Note: Further alerts for this line item are suppressed until stock is replenished above its par limit (${payload.reorderLimit} ${payload.unitOfIssue}).`,
  ]
    .filter(Boolean)
    .join('\n');

  const accent = isOut ? '#B42318' : '#B54708';
  const badgeBg = isOut ? '#FEF3F2' : '#FFFAEB';

  const bodyHtml = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e7ec;border-radius:10px;overflow:hidden;color:#101828;">
      <div style="background:#102A43;color:#ffffff;padding:20px 24px;">
        <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.8;">${escapeHtml(smtp.orgName)}</div>
        <h2 style="margin:6px 0 0;font-size:20px;font-weight:700;">${escapeHtml(severity)}</h2>
      </div>
      <div style="padding:24px;">
        <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:${badgeBg};color:${accent};font-size:12px;font-weight:600;margin-bottom:14px;">
          On-hand: ${payload.onHandQuantity} ${escapeHtml(payload.unitOfIssue)} &bull; Par Limit: ${payload.reorderLimit} ${escapeHtml(payload.unitOfIssue)}
        </div>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.5;">
          <strong>${escapeHtml(payload.itemTitle)}</strong> (<code>${escapeHtml(payload.productNumber)}</code>) at <strong>${escapeHtml(payload.siteName)}</strong> has reached its par limit after an update by ${escapeHtml(payload.actorName)}.
        </p>
        <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:20px;">
          <tr><td style="padding:8px 0;border-bottom:1px solid #eaecf0;color:#475467;">Site &amp; Bin</td><td style="padding:8px 0;border-bottom:1px solid #eaecf0;font-weight:600;text-align:right;">${escapeHtml(payload.siteName)} &middot; ${escapeHtml(payload.binLocation)}</td></tr>
          <tr><td style="padding:8px 0;border-bottom:1px solid #eaecf0;color:#475467;">Vendor</td><td style="padding:8px 0;border-bottom:1px solid #eaecf0;font-weight:600;text-align:right;">${escapeHtml(payload.vendor)}</td></tr>
          <tr><td style="padding:8px 0;border-bottom:1px solid #eaecf0;color:#475467;">Suggested Reorder</td><td style="padding:8px 0;border-bottom:1px solid #eaecf0;font-weight:600;text-align:right;">${payload.suggestedReorderQty} ${escapeHtml(payload.unitOfIssue)} (Target Max: ${payload.maximumQuantity})</td></tr>
          ${payload.orderNumber ? `<tr><td style="padding:8px 0;border-bottom:1px solid #eaecf0;color:#475467;">Approval Queue Order</td><td style="padding:8px 0;border-bottom:1px solid #eaecf0;font-weight:600;text-align:right;">${escapeHtml(payload.orderNumber)} (Pending)</td></tr>` : ''}
        </table>
        <a href="${escapeHtml(approvalUrl)}" style="display:inline-block;background:#1D5B9E;color:#ffffff;text-decoration:none;font-weight:600;padding:11px 20px;border-radius:6px;font-size:14px;">
          Review &amp; Approve Order &rarr;
        </a>
        <p style="margin:20px 0 0;font-size:12px;color:#667085;">
          Automated notification from O&amp;P Central Inventory. Duplicate low-stock emails for this item are paused until stock is replenished above ${payload.reorderLimit} ${escapeHtml(payload.unitOfIssue)}.
        </p>
      </div>
    </div>
  `.trim();

  return dispatchEmail({
    itemId: payload.itemId,
    orderId: payload.orderId,
    siteId: payload.siteId,
    recipientEmail: payload.recipientEmail,
    subject,
    bodyText,
    bodyHtml,
  });
}
