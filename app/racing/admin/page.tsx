// app/racing/admin/page.tsx: organiser-only page for drivers, competitions and the next-cup poll (incl. private feedback).
import type { Metadata } from "next";
import { adminProblem, isAdmin } from "../lib/admin-auth";
import { adminState } from "../lib/admin-state";
import { loadFeedback, loadVotes } from "../lib/poll";
import AdminApp from "./AdminApp";
import PollAdmin from "./PollAdmin";
import Login from "./Login";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "SimStats admin", robots: { index: false, follow: false } };

export default async function AdminPage() {
  if (!(await isAdmin())) return <Login problem={adminProblem()} />;
  const [initial, votes, feedback] = await Promise.all([adminState(), loadVotes(), loadFeedback()]);
  const names = Object.fromEntries(initial.view.drivers.filter((d) => d.id != null).map((d) => [d.id, d.nickname || d.name]));
  return <AdminApp initial={initial} poll={<PollAdmin poll={{ votes, feedback }} names={names} />} />;
}
