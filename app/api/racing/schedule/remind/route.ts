// POST (with the PC's bearer token): send any booking reminders that are due (9am rig time on the day
// of each slot). Called every 10 minutes by a GitHub Actions schedule (.github/workflows/racing-reminders.yml),
// so reminders go out whether or not the sim PC is on.
import { pcAuthorized } from "../../../../racing/lib/admin-auth";
import { remindBooking } from "../../../../racing/lib/notify";
import { takeDueReminders } from "../../../../racing/lib/schedule";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!pcAuthorized(req)) return Response.json({ error: "Not allowed" }, { status: 401 });
  const due = await takeDueReminders();
  let sent = 0;
  for (const r of due) {
    try {
      await remindBooking(r.booking, r.email, r.token, r.others);
      sent++;
    } catch (e) {
      console.error("reminder email", e);
    }
  }
  return Response.json({ due: due.length, sent });
}
