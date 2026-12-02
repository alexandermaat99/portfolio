// POST {id, token}: cancel a booking (the booker's token, or the admin cookie).
// The organiser hears when someone cancels their own slot; the booker hears when the organiser removes it.
import { isAdmin, sameOrigin } from "../../../../racing/lib/admin-auth";
import { after } from "next/server";
import { notifyCancelled, notifyRemoved } from "../../../../racing/lib/notify";
import { cancel, loadSchedule } from "../../../../racing/lib/schedule";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { id?: unknown; token?: unknown };
  if (typeof body.id !== "string") return Response.json({ error: "Missing booking" }, { status: 400 });
  try {
    const token = typeof body.token === "string" && body.token ? body.token : null;
    const admin = await isAdmin();
    const gone = await cancel(body.id, token, admin);
    // A token means the booker cancelled it themselves (even if the admin is logged in on this browser).
    const byBooker = !!token;
    if (gone)
      after(() => (byBooker ? notifyCancelled(gone.booking) : gone.email ? notifyRemoved(gone.booking, gone.email) : Promise.resolve())
        .catch((e) => console.error("cancel email", e)));
    return Response.json({ schedule: await loadSchedule() });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Couldn't cancel" }, { status: 403 });
  }
}
