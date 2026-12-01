// GET ?key=<RACING_CALENDAR_KEY>: the organiser's private calendar feed of practice bookings (iCalendar).
// Subscribe to it once in Google/Apple Calendar; new bookings appear and cancelled ones disappear.
import { timingSafeEqual } from "crypto";
import { calendar } from "../../../../racing/lib/notify";
import { allBookings } from "../../../../racing/lib/schedule";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const expected = process.env.RACING_CALENDAR_KEY || "";
  const given = new URL(req.url).searchParams.get("key") || "";
  const ok = expected.length >= 16 && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return new Response("Not found", { status: 404 });
  return new Response(calendar(await allBookings()), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store", "Content-Disposition": 'inline; filename="sim-practice.ics"' },
  });
}
