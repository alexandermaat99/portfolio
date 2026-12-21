// GET: the "another cup?" poll and everyone's votes (names are public; feedback only for the organiser). POST {driver_id, interest, tracks: [...], other,
// token?}: vote, or change your vote with the token you got the first time.
import { isAdmin, sameOrigin } from "../../../racing/lib/admin-auth";
import { loadFeedback, loadVotes, POLL, vote } from "../../../racing/lib/poll";
import { loadSnapshot } from "../../../racing/lib/store";

export const dynamic = "force-dynamic";

// Feedback only goes to the organiser (signed in on the admin page).
const payload = async () => ({ votes: await loadVotes(), ...((await isAdmin()) ? { feedback: await loadFeedback() } : {}) });

export async function GET() {
  return Response.json({ poll: POLL, ...(await payload()) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = Number(body.driver_id);
  const drivers = (await loadSnapshot().catch(() => null))?.data?.drivers ?? [];
  if (!Number.isInteger(id) || !drivers.some((d) => d.id === id && !d.archived))
    return Response.json({ error: "Pick your name" }, { status: 400 });
  try {
    const token = await vote(
      { driver_id: id, interest: String(body.interest ?? ""), tracks: body.tracks,
        other: typeof body.other === "string" ? body.other : null, feedback: typeof body.feedback === "string" ? body.feedback : null },
      typeof body.token === "string" ? body.token : null, await isAdmin());
    return Response.json({ token, ...(await payload()) });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Couldn't save that" }, { status: 400 });
  }
}
