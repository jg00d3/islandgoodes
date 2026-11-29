// Booking click counts and the booking page health check.
// Every "Book" link on the site goes to /book, which runs the book function:
// it records the click here and forwards the guest to ReservationKey.
import { blobStore } from './admin-auth.js';

export const RESERVATIONKEY_URL = 'https://v2.reservationkey.com/3655/reserve/c';
const CALENDAR_URL = 'https://v2.reservationkey.com/p/rooms_calsearch.asp';
const SITE_BOOK_URL = 'https://islandgoodes.com/book';
export const CHECK_USER_AGENT = 'IslandGoodes-BookingCheck/1.0';
const CLICKS_STORE = 'booking-clicks';
const DAY = 24 * 60 * 60 * 1000;

// YYYY-MM-DD in Hawaii time
export function hawaiiDate(time = Date.now()) {
  return new Date(time).toLocaleDateString('en-CA', { timeZone: 'Pacific/Honolulu' });
}

// One blob per click, so simultaneous clicks never overwrite each other.
// Stores only the time and the site page the click came from.
export async function recordBookingClick(fromPath) {
  const now = Date.now();
  const key = `${hawaiiDate(now)}/${now}-${Math.random().toString(36).slice(2, 10)}`;
  await blobStore(CLICKS_STORE).setJSON(key, { at: now, from: fromPath || '' });
}

// Clicks per day for the `days` days ending yesterday (Hawaii time), `offsetWeeks` weeks back.
export async function countBookingClicks(days = 7, offsetWeeks = 0) {
  const store = blobStore(CLICKS_STORE);
  const result = [];
  for (let i = days; i >= 1; i--) {
    const date = hawaiiDate(Date.now() - (i + offsetWeeks * 7) * DAY);
    const { blobs } = await store.list({ prefix: `${date}/` });
    result.push({ date, clicks: blobs.length });
  }
  return { total: result.reduce((sum, d) => sum + d.clicks, 0), days: result };
}

async function fetchWithTimeout(url, options = {}) {
  return fetch(url, {
    ...options,
    headers: { 'User-Agent': CHECK_USER_AGENT, ...(options.headers || {}) },
    signal: AbortSignal.timeout(15000)
  });
}

// Checks each step a guest goes through before typing their details.
// It cannot submit a reservation, because that needs a real card.
export async function checkBookingFlow() {
  const steps = [];
  const step = async (name, run) => {
    try {
      const problem = await run();
      steps.push({ name, ok: !problem, detail: problem || 'OK' });
    } catch (error) {
      steps.push({ name, ok: false, detail: error.message });
    }
  };

  await step('Book button forwards to ReservationKey', async () => {
    const res = await fetchWithTimeout(SITE_BOOK_URL, { redirect: 'manual' });
    const location = res.headers.get('location') || '';
    if (res.status < 300 || res.status > 399) return `Expected a redirect, got status ${res.status}`;
    if (location !== RESERVATIONKEY_URL) return `Forwards to ${location || 'nowhere'} instead of ReservationKey`;
  });

  await step('ReservationKey booking page loads', async () => {
    const res = await fetchWithTimeout(RESERVATIONKEY_URL);
    if (!res.ok) return `ReservationKey returned status ${res.status}`;
    const html = await res.text();
    if (!html.includes('id="resbutton"')) return 'The page has no "Make Reservation" button';
    if (!html.includes('name="checkin"')) return 'The page has no arrival date field';
  });

  await step('Room calendar loads', async () => {
    const [y, m, d] = hawaiiDate(Date.now() + 14 * DAY).split('-');
    const params = new URLSearchParams({
      addactivity: 'n', idonlinepaymenttype: '6', idautoemailschedule: '7268', taxexempt: '0',
      idpaymentprocess: '3927', numnightsidpaymentprocess2: '2', idpaymentprocess2: '0',
      idreservationpage: '7410', idaccount: '3655', amenities: '', skipdisabledperiods: '0',
      checkin: `${m}/${d}/${y}`
    });
    const res = await fetchWithTimeout(`${CALENDAR_URL}?${params}`);
    if (!res.ok) return `ReservationKey returned status ${res.status}`;
    const html = await res.text();
    if (!/ISLAND GOODE/i.test(html)) return 'The calendar came back without Island Goodes rooms';
  });

  return { ok: steps.every(s => s.ok), checkedAt: new Date().toISOString(), steps };
}
