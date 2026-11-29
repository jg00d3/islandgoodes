// Weekly booking page check (run by the GitHub workflow). Emails both owners if any step fails.
import { requireAdminOrJob } from './lib/admin-auth.js';
import { checkBookingFlow } from './lib/booking.js';
import { Resend } from 'resend';

const NOTIFY_EMAILS = ['sysadmroot@gmail.com', 'goodegarvin@gmail.com'];

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

async function sendAlert(result) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const rows = result.steps.map(s =>
    `<li style="margin-bottom:6px;"><strong>${s.ok ? 'OK' : 'FAILED'}</strong>: ${escapeHtml(s.name)}${s.ok ? '' : ` (${escapeHtml(s.detail)})`}</li>`
  ).join('');
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <h2 style="color: #c0392b;">Booking page check failed</h2>
      <p>The weekly check of the website's booking path found a problem. Guests may not be able to make reservations.</p>
      <ul>${rows}</ul>
      <p>Try it yourself: go to <a href="https://islandgoodes.com">islandgoodes.com</a>, tap Book, and pick some nights.
      If ReservationKey's page is broken, call ReservationKey support.</p>
      <p style="color:#999;font-size:12px;">Checked ${escapeHtml(result.checkedAt)}</p>
    </div>`;
  for (const email of NOTIFY_EMAILS) {
    try {
      await resend.emails.send({
        from: 'Island Goodes (No Reply) <noreply@islandgoodes.com>',
        to: [email],
        subject: 'ACTION NEEDED: Island Goodes booking page check failed',
        html
      });
    } catch (error) {
      console.error(`Failed to send booking alert to ${email}:`, error.message);
    }
  }
}

export const handler = async (event) => {
  const denied = await requireAdminOrJob(event);
  if (denied) return denied;

  const result = await checkBookingFlow();
  console.log('Booking check:', JSON.stringify(result));
  if (!result.ok) await sendAlert(result);

  return {
    // 500 on failure so the GitHub workflow run also shows as failed
    statusCode: result.ok ? 200 : 500,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(result)
  };
};
