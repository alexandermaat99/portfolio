// GET: the practice schedule (open windows + bookings, names only), and whether this browser is the admin's.
import { isAdmin } from "../../../racing/lib/admin-auth";
import { loadSchedule } from "../../../racing/lib/schedule";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ ...(await loadSchedule()), admin: await isAdmin() }, { headers: { "Cache-Control": "no-store" } });
}
