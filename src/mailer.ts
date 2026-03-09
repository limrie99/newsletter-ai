import nodemailer from "nodemailer";
import type { FullNewsletter } from "./agent.js";
import { renderHtml } from "./template.js";

const RECIPIENTS = ["lhi@southerncast.com", "imrie@southerncast.com"];

export async function sendNewsletter(newsletter: FullNewsletter): Promise<void> {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_PASS;

  if (!user || !pass) {
    throw new Error(
      "GMAIL_USER and GMAIL_PASS must be set to send email.\n" +
      "  GMAIL_PASS should be a Gmail App Password (not your regular password).\n" +
      "  Generate one at: Google Account → Security → App Passwords"
    );
  }

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
  });

  const html = renderHtml(newsletter);

  const info = await transporter.sendMail({
    from: `"Doug's Daily Debrief" <${user}>`,
    to: RECIPIENTS.join(", "),
    subject: newsletter.date_label,
    html,
  });

  console.log(`  📧  Sent to ${RECIPIENTS.join(", ")} (${info.messageId})`);
}
