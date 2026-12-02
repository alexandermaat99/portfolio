// POST: hide the "failed" notices from the PC's last sync.
import { isAdmin, sameOrigin } from "../../../../racing/lib/admin-auth";
import { adminState } from "../../../../racing/lib/admin-state";
import { clearQueueResult } from "../../../../racing/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!sameOrigin(req) || !(await isAdmin())) return Response.json({ error: "Not logged in" }, { status: 401 });
  await clearQueueResult();
  return Response.json(await adminState(), { headers: { "Cache-Control": "no-store" } });
}
