"use client";
// app/racing/compete.tsx: read-only view of SimStats competitions (rules, countdown, standings, pool).

import { useContext, type CSSProperties, type ReactNode } from "react";
import s from "./racing.module.css";
import type { Competition, Driver, TrackAnalysis } from "./lib/types";
import { Avatar, CarLabel, DriverName, TrackIcon, TrackMapsContext } from "./visuals";
import { SECTOR_COLORS, TrackDiagram, turnsBySector } from "./trackdiagram";
import { trackInfo } from "./lib/tracks";
import { rigTzLabel, rigWhen } from "./lib/rigtime";

const PHASE_LABEL: Record<Competition["phase"], string> = {
  upcoming: "Not started",
  practice: "Practice",
  between: "Practice closed",
  attack: "Hot lap",
  paused: "Hot lap paused",
  finished: "Finished",
};

function fmtLap(t: number | null | undefined) {
  if (t == null) return "—";
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(3).padStart(6, "0")}`;
}
const money = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
// Shown on the rig's clock (that's where you'll be), with the zone so it's never ambiguous.
const when = (ts: number | null) => (ts ? `${rigWhen(ts)} ${rigTzLabel(ts)}` : "—");
const limit = (laps: number | null, mins: number | null) =>
  [laps ? `${laps} laps` : "", mins ? `${mins} min` : ""].filter(Boolean).join(" or ") || "unlimited";

// The phase as of right now (the snapshot can be minutes old).
export function phaseNow(c: Competition, now: number): Competition["phase"] {
  // The organiser paused it at the rig (the schedule can't know that).
  if (c.phase === "paused" && c.attack_end && now < c.attack_end) return "paused";
  if (c.practice_start && c.practice_end && c.practice_start <= now && now < c.practice_end) return "practice";
  if (!c.attack_start || !c.attack_end) return "upcoming"; // dates to be decided
  if (c.attack_start <= now && now < c.attack_end) return "attack";
  if (now >= c.attack_end) return "finished";
  if (c.practice_end && now >= c.practice_end) return "between";
  return "upcoming";
}

function countdown(ts: number, now: number) {
  const left = Math.max(0, ts - now);
  const d = Math.floor(left / 86400), h = Math.floor((left % 86400) / 3600), m = Math.floor((left % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

function nextDeadline(c: Competition, now: number): [number, string] | null {
  const marks: [number | null, string][] = [
    [c.practice_start, "practice opens"], [c.practice_end, "practice closes"],
    [c.attack_start, "hot lap opens"], [c.attack_end, "hot lap closes"],
  ];
  const next = marks.filter(([t]) => t && t > now).sort((a, b) => (a[0] as number) - (b[0] as number))[0];
  return next ? [next[0] as number, next[1]] : null;
}

export function CompeteView({ comps, drivers, now, onSchedule, analysis }: {
  comps: Competition[]; drivers: Driver[]; now: number; onSchedule?: () => void; analysis?: Record<string, TrackAnalysis>;
}) {
  if (!comps.length)
    return (
      <>
        <div className={`${s.card} ${s.empty}`}>No competition running right now.</div>
        <section className={s.card}>
          <h2 className={s.cardTitle}><span>How competitions work</span></h2>
          <Rules plain />
        </section>
      </>
    );
  return (
    <>
      {comps.map((c) => (
        // Wide screens: rules in their own card beside the competition. Phones: a
        // collapsible row inside the card (the side card is hidden).
        <div key={c.id} className={s.compLayout}>
          <CompCard c={c} drivers={drivers} now={now} />
          <div className={s.sideCol}>
            <EnterCard c={c} onSchedule={onSchedule} />
            <PrizeCard c={c} />
            <aside className={`${s.card} ${s.rulesSide}`}>
              <h2 className={s.cardTitle}><span>Rules</span></h2>
              <Rules c={c} plain />
            </aside>
          </div>
          <TrackCard c={c} />
          <TrackLimitsCard c={c} bounds={analysis?.[c.track_key ?? ""]?.sector_bounds} />
        </div>
      ))}
    </>
  );
}

// The rules, short (drivers are smart), filled in from the competition's settings. The
// card above already shows track, cars, dates and money, so this is just the mechanics.
// Keep in step with SimStats' competition.py: that's what actually scores it.
// The rules: only what isn't obvious. Track, cars, dates and money are on the card.
// Keep in step with SimStats' competition.py: that's what actually scores it.
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const both = (a: string, b: string, sep: string) => [a, b].filter(Boolean).join(sep);

// Practice happens if it has dates, or (while dates are undecided) if it has a limit set.
const hasPractice = (c: Competition) =>
  !!c.practice_start || (!c.attack_start && !!(c.practice_laps || c.practice_minutes));

// "week" / "night" from how long a window is (so a one-night hot lap reads right).
function span(start: number | null, end: number | null) {
  if (!start || !end) return "";
  const days = (end - start) / 86400;
  return days <= 1.5 ? " night" : days >= 5 && days <= 9 ? " week" : "";
}

function Rules({ c, plain = false }: { c?: Competition; plain?: boolean }) {
  const warmups = c?.attack_warmup_laps ?? 0;
  const shots = c ? both(c.attack_laps ? plural(c.attack_laps, "shot") : "", c.attack_minutes ? `${c.attack_minutes} min` : "", " or ") || "unlimited shots" : "a few shots";
  const lead = c ? `1 out-lap${warmups ? ` + ${plural(warmups, "warm-up")}` : ""}` : "an out-lap and a couple of warm-ups";
  const practice = c ? both(c.practice_laps ? plural(c.practice_laps, "lap") : "", c.practice_minutes ? `${c.practice_minutes} min` : "", " or ") : "";
  const bonus = c ? both(c.practice_bonus_laps ? `+${plural(c.practice_bonus_laps, "lap")}` : "", c.practice_bonus_minutes ? `+${c.practice_bonus_minutes} min` : "", " / ") : "";
  const either = c ? !!(c.practice_laps && c.practice_minutes) : true;

  const rules: ReactNode[] = [];
  if (!c || hasPractice(c))
    rules.push(
      <>
        <b>Practice{c ? span(c.practice_start, c.practice_end) : " week"}:</b>{" "}
        {practice ? <>up to {practice}{either ? ", whichever comes first" : ""}.</> : c ? <>as much as you like.</> : <>a set number of laps or minutes, whichever comes first.</>}
        {" "}New to the sim?{" "}
        {c && bonus ? <><b>{bonus}</b> more here, and learn</> : <>Learn</>} the car at Lime Rock or another short track first:
        laps there don&apos;t count.
      </>,
    );
  rules.push(
    <>
      <b>Hot lap{c ? span(c.attack_start, c.attack_end) : " week (or one night together)"}:</b> each time you get in, {lead}{" "}
      {warmups || !c ? "are" : "is"} free. Then <b>{shots}</b>; your best clean one counts.
    </>,
    <>
      <b>Clean means iRacing counts it:</b> no incident points (all 4 wheels off is 1x, a spin 2x, contact 4x) and
      no black flag of any kind (a penalty or a cut-the-track warning). Kerbs are fine. Pit road, a reset or a tow
      voids it too. A voided lap still uses up the shot.
    </>,
    <>Tied? No tie-break: both get another shot.</>,
    <>Shoes off in the house. Shoes on the sim are optional.</>,
  );

  const list = (
    <ul className={s.rulesList}>
      {rules.map((r, i) => (
        <li key={i}>{r}</li>
      ))}
    </ul>
  );
  if (plain) return list;
  return (
    <details className={s.rules}>
      <summary>
        <span className={s.rulesLabel}>Rules</span>
        <span className={s.rulesGist}>{lead} · {shots} · best clean lap</span>
      </summary>
      {list}
    </details>
  );
}

function CompCard({ c, drivers, now }: { c: Competition; drivers: Driver[]; now: number }) {
  const phase = phaseNow(c, now);
  const next = nextDeadline(c, now);
  const attack = phase === "attack" || phase === "paused" || phase === "finished";
  const driverOf = (id: number) => drivers.find((d) => d.id === id);
  return (
    <section className={s.card}>
      <div className={s.compHead}>
        <div className={s.titleRow}>
          <TrackIcon trackKey={c.track_key} large />
          <div>
            <h3 className={s.compName}>{c.name}</h3>
            <div className={s.car}>
              {c.track_name}
              {c.track_config ? ` – ${c.track_config}` : ""}
            </div>
          </div>
        </div>
        <span className={`${s.chip} ${phase === "attack" ? s.chipLive : phase === "practice" ? s.chipGood : ""}`}>
          {c.attack_start ? PHASE_LABEL[phase] : "Dates TBD"}
        </span>
      </div>

      <div className={`${s.compStrip} ${s.num}`}>
        <div>
          <b>{money(c.pool_cents)}</b>
          <span>pool · {money(c.fee_cents)} entry</span>
        </div>
        <div>
          <b>{c.payouts.map((p) => money(p.cents)).join(" / ")}</b>
          <span>{c.payouts.map((p) => `P${p.place}`).join(" / ")}</span>
        </div>
        <div>
          {next ? (
            <>
              <b>{countdown(next[0], now)}</b>
              <span>until {next[1]}</span>
            </>
          ) : !c.attack_start ? (
            <>
              <b>TBD</b>
              <span>dates not set yet</span>
            </>
          ) : (
            <>
              <b>Done</b>
              <span>{when(c.attack_end)}</span>
            </>
          )}
        </div>
      </div>

      <dl className={s.compRules}>
        <div>
          <dt>Cars</dt>
          <dd>
            {c.cars.map((n) => (
              <span key={n} className={s.carItem}>
                <CarLabel car={n} />
              </span>
            ))}
          </dd>
        </div>
        {hasPractice(c) && (
          <div>
            <dt>Practice</dt>
            <dd>
              {c.practice_start ? `${when(c.practice_start)} → ${when(c.practice_end)}` : "Dates TBD"} · {limit(c.practice_laps, c.practice_minutes)} each
              {c.practice_bonus_laps || c.practice_bonus_minutes
                ? ` · beginners: ${both(c.practice_bonus_laps ? `+${c.practice_bonus_laps} laps` : "", c.practice_bonus_minutes ? `+${c.practice_bonus_minutes} min` : "", " / ")}`
                : ""}
            </dd>
          </div>
        )}
        <div>
          <dt>Hot lap</dt>
          <dd>
            {c.attack_start ? `${when(c.attack_start)} → ${when(c.attack_end)}` : "Dates TBD"} · {limit(c.attack_laps, c.attack_minutes)} each
            {c.attack_warmup_laps ? ` + ${plural(c.attack_warmup_laps, "warm-up lap")} per visit` : ""}, best clean lap counts
          </dd>
        </div>
      </dl>
      <Rules c={c} />

      {c.standings.length ? (
        <table className={`${s.board} ${s.num}`}>
          <thead>
            <tr>
              <th />
              <th>Driver</th>
              <th>{attack ? "Best" : "Practice"}</th>
              {attack && <th className={s.hideSm}>Gap</th>}
              <th>{attack ? "Used" : "Time"}</th>
            </tr>
          </thead>
          <tbody>
            {c.standings.map((r) => {
              const d = driverOf(r.driver_id);
              return (
                <tr key={r.driver_id} className={r.pos === 1 && attack ? s.p1 : ""}>
                  <td className={s.pos} title={attack && r.tie ? "Tied: both get another shot" : undefined}>
                    {attack && r.pos ? `${r.tie ? "T" : ""}${r.pos}` : "–"}
                  </td>
                  <td className={s.name}>
                    <span className={s.nameInner}>
                      <Avatar driver={d} size="sm" />
                      <span>
                        {d && <DriverName driver={d} />}
                        {attack && r.best_car && (
                          <span className={s.bestCar}>
                            <CarLabel car={r.best_car} />
                          </span>
                        )}
                      </span>
                    </span>
                  </td>
                  {attack ? (
                    <>
                      <td className={s.best}>{r.locked ? <span title="Leading: the time unlocks when the last driver is done">🔒 locked</span> : fmtLap(r.best)}</td>
                      <td className={`${s.muted} ${s.hideSm}`}>{r.gap == null ? "" : r.gap === 0 ? "—" : `+${r.gap.toFixed(3)}`}</td>
                      <td className={s.muted}>
                        {r.attack_laps_used}
                        {(r.attack_laps_limit ?? c.attack_laps) ? `/${r.attack_laps_limit ?? c.attack_laps}` : ""}
                        {r.attack_laps_over > 0 && <span className={`${s.chip} ${s.chipBad}`} style={{ marginLeft: 6 } as CSSProperties}>+{r.attack_laps_over}</span>}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className={s.muted}>
                        {r.practice_laps_used}
                        {(r.practice_laps_limit ?? c.practice_laps) ? `/${r.practice_laps_limit ?? c.practice_laps}` : ""} laps
                        {r.rookie && <span className={s.chip} style={{ marginLeft: 6 } as CSSProperties} title="Beginner: extra practice">new</span>}
                      </td>
                      <td className={s.muted}>{Math.round(r.practice_seconds_used / 60)}m</td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <div className={s.empty}>No entrants yet.</div>
      )}
      <div className={`${s.small} ${s.muted}`} style={{ marginTop: 10 }}>
        {c.entrants} entrant{c.entrants === 1 ? "" : "s"} · laps count on this track, in an allowed car, inside the window
      </div>
    </section>
  );
}

/** The competition track: map, key facts, a bit of history and where the time is. */
function TrackCard({ c }: { c: Competition }) {
  const t = trackInfo(c.track_name, c.track_config);
  if (!t) return null;
  return (
    <section className={`${s.card} ${s.tcCard}`}>
      <h2 className={s.cardTitle}><span>The track</span><span className={s.small}>{t.layout} layout</span></h2>
      <div className={s.tcGrid}>
        {t.map && (
          // Plain <img> (small, and stays off Vercel's image optimization quota); inverted for the dark theme.
          // eslint-disable-next-line @next/next/no-img-element
          <img className={s.tcMap} src={t.map} alt={`${t.name} track map with corner numbers`} width={1254} height={880} loading="lazy" />
        )}
        <div className={s.tcFacts}>
          {t.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className={s.tcLogo} src={t.logo} alt={t.name} width={480} height={270} loading="lazy" />
          )}
          <div className={`${s.tcStats} ${s.num}`}>
            <span><b>{t.lengthKm} km</b>{t.lengthMi} mi</span>
            <span><b>{t.turns}</b>turns</span>
            <span><b>{t.location.split(",")[0]}</b>{t.location.split(",").slice(-1)[0].trim()}</span>
          </div>
          {t.corners && <p className={`${s.small} ${s.muted}`}>{t.corners}</p>}
          <p className={s.tcText}><b>Where the time is.</b> {t.tips}</p>
          <p className={`${s.tcText} ${s.muted}`}>{t.history}</p>
        </div>
      </div>
    </section>
  );
}

/** The track drawn from our own laps with its timing sectors and turn numbers, and iRacing's track-limit rules. */
function TrackLimitsCard({ c, bounds }: { c: Competition; bounds: number[] | null | undefined }) {
  const maps = useContext(TrackMapsContext);
  const t = trackInfo(c.track_name, c.track_config);
  const map = c.track_key ? maps[c.track_key] : undefined;
  if (!t?.turnList || !map) return null;
  const limits = t.turnList.filter((x) => x.limit);
  const secs = bounds && bounds.length > 1 ? bounds : null;
  const which = secs ? turnsBySector(secs, t.turnList) : [];
  return (
    <section className={`${s.card} ${s.tcCard}`}>
      <h2 className={s.cardTitle}><span>Sectors &amp; track limits</span><span className={s.small}>iRacing&apos;s rules</span></h2>
      <div className={s.tcGrid}>
        <figure style={{ margin: 0 }}>
          <TrackDiagram map={map} bounds={secs} turns={t.turnList} label={`${t.name} with its sectors and turn numbers`} />
          <figcaption className={`${s.tlKey} ${s.muted}`}>
            {secs?.map((b, k) => {
              const e = k + 1 < secs.length ? secs[k + 1] : 1;
              return (
                <span key={k} style={{ "--c": SECTOR_COLORS[k % SECTOR_COLORS.length] } as CSSProperties}>
                  <i />
                  <b style={{ color: "var(--ink)" }}>S{k + 1}</b> {which[k] && `${which[k]} · `}
                  <span className={s.num}>{Math.round(b * 100)}–{Math.round(e * 100)}%</span>
                </span>
              );
            })}
            <span>red number = its own track limit · dashed line = start/finish</span>
          </figcaption>
        </figure>
        <div className={s.tcFacts}>
          <p className={s.tcText}>{t.limitsRule}</p>
          <ul className={s.tlList}>
            {limits.map((x) => (
              <li key={x.n}>
                <span className={s.tlBadge}>{x.n}</span>
                <span><b>Turn {x.n}.</b> {x.limit}</span>
              </li>
            ))}
          </ul>
          <p className={`${s.tcText} ${s.muted}`}>
            A lap stops counting when iRacing gives it an incident point (going 4 wheels off is a 1x) or shows a black
            flag for cutting. SimStats reads both straight from iRacing, so the sim is the referee.
          </p>
        </div>
      </div>
    </section>
  );
}

// Trophy pictures per competition (by name), supplied by the organiser.
const TROPHIES: { match: RegExp; src: string; alt: string }[] = [
  { match: /red bull winter cup/i, src: "/racing/trophy-red-bull-winter-cup.png", alt: "The Red Bull Winter Cup trophy: the Red Bull Ring's outline on a black base" },
];

/** What the winner gets: the pot (paid so far, and if everyone pays) and the trophy. */
function PrizeCard({ c }: { c: Competition }) {
  const trophy = TROPHIES.find((t) => t.match.test(c.name));
  const ifAll = c.entrants * (c.fee_cents ?? 0);
  const split = c.payouts.length > 1 ? c.payouts.map((p) => `P${p.place} ${p.percent}%`).join(" · ") : "Winner takes it all";
  return (
    <section className={`${s.card} ${s.prize}`}>
      <h2 className={s.cardTitle}><span>The prize</span><span className={s.small}>{split}</span></h2>
      {trophy && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={s.trophy} src={trophy.src} alt={trophy.alt} width={640} height={654} />
      )}
      <div className={`${s.prizeNums} ${s.num}`}>
        <span><b>{money(ifAll)}</b>pot with all {c.entrants} in</span>
        <span><b>{money(c.pool_cents)}</b>paid so far ({c.paid_count ?? 0})</span>
      </div>
      {trophy && <p className={`${s.small} ${s.muted}`} style={{ margin: "8px 0 0" }}>Plus the trophy.</p>}
    </section>
  );
}

// How to get in: the organiser's Venmo (entry fees go straight to them).
const VENMO = "alexander-maat";

function EnterCard({ c, onSchedule }: { c: Competition; onSchedule?: () => void }) {
  const fee = money(c.fee_cents ?? 0);
  return (
    <section className={`${s.card} ${s.enter}`}>
      <h2 className={s.cardTitle}><span>How to enter</span></h2>
      <ol className={s.enterSteps}>
        <li>Ask Alex to add you (he&apos;ll put you on the list).</li>
        <li>
          Venmo <b>{fee}</b> to{" "}
          <a href={`https://venmo.com/u/${VENMO}`} target="_blank" rel="noopener noreferrer"><b>@{VENMO}</b></a>.
        </li>
        <li>
          Book your practice hours on the{" "}
          <button type="button" className={s.linkLike} onClick={onSchedule}><b>Schedule</b></button> tab.
        </li>
      </ol>
    </section>
  );
}
