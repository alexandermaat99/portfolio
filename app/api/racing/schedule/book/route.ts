// POST {start, people: [{name, driver_id?, email?}]}: book a 1-hour slot for one or more people
// (the old {start, name, driver_id} still works). Returns a cancel token per booking.
// Emails: one to the organiser for the group, and a confirmation to each person we have an
// email for (drivers' emails come from the private admin data; anyone else can type theirs).
import { sameOrigin } from "../../../../racing/lib/admin-auth";
import { after } from "next/server";
import { confirmBooking, notifyBooked } from "../../../../racing/lib/notify";
import { book, loadSchedule, type PublicBooking } from "../../../../racing/lib/schedule";
import { driverEmails, loadSnapshot } from "../../../../racing/lib/store";

export const dynamic = "force-dynamic";

const MAX_PEOPLE = 8;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface Person { name: string; driver_id: number | null; email: string | null }

function people(body: Record<string, unknown>): Person[] {
  const raw = Array.isArray(body.people) ? body.people : [{ name: body.name, driver_id: body.driver_id, email: body.email }];
  return raw.slice(0, MAX_PEOPLE).map((p: Record<string, unknown>) => ({
    name: typeof p?.name === "string" ? p.name : "",
    driver_id: Number.isInteger(p?.driver_id) && (p.driver_id as number) > 0 ? (p.driver_id as number) : null,
    email: typeof p?.email === "string" && EMAIL.test(p.email.trim()) && p.email.length <= 120 ? p.email.trim() : null,
  }));
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const list = people(body);
  if (!list.length || list.every((p) => !p.name.trim())) return Response.json({ error: "Pick who's driving" }, { status: 400 });
  const emails = await driverEmails().catch(() => new Map<number, string>());
  // Someone typed a driver's name instead of picking them: link the booking to that driver
  // (their color on the schedule, their email for the confirmation).
  const drivers = (await loadSnapshot().catch(() => null))?.data?.drivers ?? [];
  const lower = (x: string | null | undefined) => (x ?? "").trim().toLowerCase();
  for (const p of list) {
    if (p.driver_id != null) continue;
    const d = drivers.find((x) => x.id > 0 && !x.archived && (lower(x.nickname) === lower(p.name) || lower(x.name) === lower(p.name)));
    if (d) p.driver_id = d.id;
  }
  const done: { booking: PublicBooking; token: string; email: string | null }[] = [];
  const errors: string[] = [];
  for (const p of list) {
    if (!p.name.trim()) continue;
    const email = p.email ?? (p.driver_id != null ? emails.get(p.driver_id) ?? null : null);
    try {
      done.push({ ...(await book(Number(body.start), p.name, p.driver_id, email)), email });
    } catch (e) {
      errors.push(e instanceof Error ? e.message : `Couldn't book ${p.name}`);
    }
  }
  if (!done.length) return Response.json({ error: errors.join(" · ") || "Couldn't book that" }, { status: 400 });
  // Emails never slow down or block the booking.
  after(async () => {
    await notifyBooked(done.map((d) => d.booking)).catch((e) => console.error("booking email", e));
    for (const d of done) {
      if (!d.email) continue;
      const others = done.filter((x) => x !== d).map((x) => x.booking.name);
      await confirmBooking(d.booking, d.email, d.token, others).catch((e) => console.error("confirmation email", e));
    }
  });
  return Response.json({
    bookings: done.map(({ booking, token, email }) => ({ booking, token, emailed: !!email })),
    errors,
    // the first booking, for callers using the old single-person format
    booking: done[0].booking, token: done[0].token,
    schedule: await loadSchedule(),
  });
}
