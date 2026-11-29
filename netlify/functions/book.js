// Public. Every "Book" link points to /book, which runs this function.
// It counts the click and forwards the guest to ReservationKey's own booking page.
// Do not embed ReservationKey in an iframe: "Make Reservation" fails with "Bad Request" there.
import { RESERVATIONKEY_URL, CHECK_USER_AGENT, recordBookingClick } from './lib/booking.js';

const BOT_PATTERN = /bot|crawl|spider|slurp|preview|monitor|curl|wget|python|headless|facebookexternalhit/i;

function fromPath(event) {
  try {
    const referer = new URL(event.headers?.referer || event.headers?.Referer || '');
    return /(^|\.)islandgoodes\.com$/.test(referer.hostname) ? referer.pathname.slice(0, 200) : '';
  } catch {
    return '';
  }
}

export const handler = async (event) => {
  const userAgent = event.headers?.['user-agent'] || '';
  const countable = event.httpMethod === 'GET' && userAgent && userAgent !== CHECK_USER_AGENT && !BOT_PATTERN.test(userAgent);

  if (countable) {
    // Counting must never stop a guest from booking, so give it at most 1.5 seconds.
    await Promise.race([
      recordBookingClick(fromPath(event)).catch(error => console.error('Booking click not recorded:', error.message)),
      new Promise(resolve => setTimeout(resolve, 1500))
    ]);
  }

  return {
    statusCode: 302,
    headers: { Location: RESERVATIONKEY_URL, 'Cache-Control': 'no-store' },
    body: ''
  };
};
