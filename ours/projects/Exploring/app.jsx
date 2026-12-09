// app.jsx — Our Exploring

// ─── Auth import ──────────────────────────────────────────────────────────
const { AuthProvider: ExAuthProvider, useAuth: useExAuth } = window._oursAuth;

// ─── Constants ────────────────────────────────────────────────────────────

const STATUSES = [
  { id: 'dreaming',  label: 'Dreaming',      color: 'var(--ink-fade)',   bg: 'transparent',                                      border: 'var(--rule)' },
  { id: 'planning',  label: 'Planning',      color: 'var(--ink)',        bg: 'color-mix(in oklch, var(--navy) 8%, transparent)', border: 'var(--navy)' },
  { id: 'booked',    label: 'Booked',        color: 'var(--accent-ink)', bg: 'var(--accent)',                                    border: 'var(--accent)' },
  { id: 'prepping',  label: 'Getting ready', color: 'var(--accent-ink)', bg: 'var(--terracotta)',                                border: 'var(--terracotta)' },
  { id: 'away',      label: 'Away',          color: 'var(--paper)',      bg: 'var(--navy)',                                      border: 'var(--navy)' },
  { id: 'done',      label: 'Home again',    color: 'var(--ink-fade)',   bg: 'color-mix(in oklch, var(--olive) 12%, transparent)', border: 'var(--olive)' },
];
// Stages a member can set in the trip sheet. Getting ready and Away follow the
// calendar (EXPL-SPOT-003); Home again can also be set by hand for trips that
// never had dates.
const SHEET_STATUSES = ['dreaming', 'planning', 'booked', 'done'];
const T = window.OursTrips; // shared with the hub and Pantry (ours/shared/exploring-status.js)

const DURATION_PRESETS = [
  { label: 'Day trip', days: 1 },
  { label: 'Weekend',  days: 2 },
  { label: '3 days',   days: 3 },
  { label: '5 days',   days: 5 },
  { label: '1 week',   days: 7 },
];

// ─── Preference options (stored now, power GCal queries later) ─────────────

const WINDOW_TYPES = [
  { id: 'long-weekend', label: 'Thu – Sun',    emoji: '🗓', hint: 'Long weekend starts' },
  { id: 'weekend',      label: 'Sat & Sun',    emoji: '📅', hint: 'Standard weekend' },
  { id: 'weekdays',     label: 'Weekdays OK',  emoji: '💼', hint: 'Any day of the week' },
  { id: 'any',          label: 'Anytime',      emoji: '🤷', hint: 'Just find us a window' },
];

const DEPART_TIMES = [
  { id: 'morning',   label: 'Morning',   emoji: '🌅', hint: 'Leave before noon' },
  { id: 'afternoon', label: 'Afternoon', emoji: '☀️',  hint: 'After lunch' },
  { id: 'flexible',  label: 'Flexible',  emoji: '🤔', hint: "Doesn't matter" },
];

const WHO_COMING = [
  { id: 'us',      label: 'Just us',       emoji: '👫' },
  { id: 'family',  label: 'Family trip',   emoji: '👨‍👩‍👧' },
  { id: 'friends', label: 'Friends too',   emoji: '🎉' },
  { id: 'solo',    label: 'Solo',          emoji: '🧍' },
];

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAY_NAMES = ['Su','Mo','Tu','We','Th','Fr','Sa'];

// ─── Helpers ──────────────────────────────────────────────────────────────

function fmt(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m-1]} ${d}, ${y}`;
}

function fmtCost(n) {
  if (!n && n !== 0) return '';
  return '$' + Number(n).toLocaleString();
}

function daysUntil(iso) {
  if (!iso) return null;
  const today = new Date(); today.setHours(0,0,0,0);
  const target = new Date(iso + 'T00:00:00');
  return Math.round((target - today) / 86400000);
}

function statusInfo(id) {
  return STATUSES.find(s => s.id === id) || STATUSES[0];
}

function addDays(isoDate, n) {
  // Returns the last day of a trip: startDate + (n-1) days
  if (!isoDate || !n) return '';
  const d = new Date(isoDate + 'T00:00:00');
  d.setDate(d.getDate() + n - 1);
  return d.toISOString().slice(0, 10);
}

function durationLabel(days) {
  if (days === 1) return 'Day trip';
  if (days === 2) return 'Weekend';
  if (days === 7) return '1 week';
  if (days === 14) return '2 weeks';
  return `${days} days`;
}

// Find upcoming windows of N consecutive days between today and targetDate.
// Respects windowType preference — future: replace body with GCal free/busy query.
// gcalReady flag: when true, skip local logic and use GCal API instead.
function findWindows(targetDateIso, durationDays, prefs = {}) {
  if (!targetDateIso) return [];
  const today = new Date(); today.setHours(0,0,0,0);
  const end   = new Date(targetDateIso + 'T00:00:00');
  if (end <= today) return [];

  const windowType = prefs.windowType || 'any';
  const departTime = prefs.departTime || 'flexible'; // stored for GCal, not used locally yet

  // Which day-of-week starts are valid for this preference?
  // DOW: 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
  function isValidStart(dow) {
    if (windowType === 'long-weekend') {
      // Thu or Fri starts → run through weekend
      return durationDays <= 4 ? [4, 5].includes(dow) : [4, 5, 6].includes(dow);
    }
    if (windowType === 'weekend') {
      // Sat start for 1-2 days; Fri start for 3-day
      return durationDays <= 2 ? dow === 6 : [5, 6].includes(dow);
    }
    if (windowType === 'weekdays') {
      // Mon–Wed start so trip doesn't bleed into next week awkwardly
      return durationDays <= 5 ? [1, 2, 3].includes(dow) : true;
    }
    // 'any' — prefer Fri/Sat/Sun for short, Mon for long
    if (durationDays <= 3) return [4, 5, 6, 0].includes(dow);
    if (durationDays <= 7) return dow === 1;
    return true; // multi-week: any start
  }

  const windows = [];
  const cur = new Date(today);

  while (cur < end && windows.length < 5) {
    const dow = cur.getDay();
    const windowEnd = new Date(cur);
    windowEnd.setDate(cur.getDate() + durationDays - 1);

    if (windowEnd < end && isValidStart(dow)) {
      const startM = cur.getMonth(), startD = cur.getDate();
      const endM   = windowEnd.getMonth(), endD = windowEnd.getDate();
      const startLabel = `${MONTHS[startM].slice(0,3)} ${startD}`;
      const endLabel   = durationDays > 1 ? `– ${MONTHS[endM].slice(0,3)} ${endD}` : '';
      windows.push({
        start:     cur.toISOString().slice(0,10),
        end:       windowEnd.toISOString().slice(0,10),
        label:     `${startLabel} ${endLabel}`.trim(),
        daysUntil: Math.round((cur - today) / 86400000),
        // departTime stored on window for GCal event creation
        departTime,
      });
    }
    cur.setDate(cur.getDate() + 1);
  }
  return windows;
}

function googleCalUrl(trip, win) {
  // win can be a window object {start, departTime} or a plain ISO string
  const startIso   = typeof win === 'string' ? win : win.start;
  const departTime = typeof win === 'object'  ? win.departTime : null;
  if (!startIso) return null;

  const endDate = new Date(startIso + 'T00:00:00');
  endDate.setDate(endDate.getDate() + trip.duration);
  const fmt8 = d => d.replace(/-/g, '');
  const start8 = fmt8(startIso);
  const end8   = fmt8(endDate.toISOString().slice(0,10));

  const whoLabel = trip.whosComing
    ? { us: 'Just us', family: 'Family trip', friends: 'Friends too', solo: 'Solo' }[trip.whosComing]
    : null;
  const timeLabel = departTime && departTime !== 'flexible'
    ? `Depart: ${departTime}`
    : null;

  const details = [
    trip.estimatedCost ? `Est. cost: $${Number(trip.estimatedCost).toLocaleString()}` : '',
    whoLabel,
    timeLabel,
    trip.notes || '',
  ].filter(Boolean).join(' · ');

  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(trip.name)}&dates=${start8}/${end8}&details=${encodeURIComponent(details)}&sf=true`;
}

// ─── Spotlight, stage history and money helpers ───────────────────────────

const BOOKING_TYPES = [
  { id: 'stay',   label: 'Stay' },
  { id: 'travel', label: 'Getting there' },
  { id: 'activity', label: 'Activity' },
  { id: 'other',  label: 'Other' },
];
const STARTER_PREP = ['Hold the mail', 'Charge devices', 'Chargers and adapters', 'Medications', 'Take out the trash'];
const MOMENT_MAX = 280;
const OTD_KEY = 'ex_otd_dismissed';

function whoName(user) { return ((user && user.displayName) || 'Someone').split(' ')[0]; }
function parseCost(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(String(raw).replace(/[^0-9.]/g, ''));
  return isFinite(n) && n > 0 ? n : null;
}
function pctDiff(from, to) {
  const diff = to - from;
  return `${diff > 0 ? '+' : diff < 0 ? '-' : '±'}${Math.round(Math.abs(diff) / from * 100)}%`;
}
function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
function daysLabel(n) { return `${n} day${n === 1 ? '' : 's'}`; }
const DATE_FMT = { month: 'short', day: 'numeric', year: 'numeric' };
function fmtDateMs(ms) { return new Date(ms).toLocaleDateString('en-US', DATE_FMT); }
function fmtShortIso(iso) { return T.fmtShort(iso); }
function dateRange(trip) {
  if (!trip.startDate) return '';
  const end = T.tripEnd(trip);
  return end === trip.startDate ? fmt(trip.startDate) : `${fmt(trip.startDate)} – ${fmt(end)}`;
}
function stageOf(trip) { return T.effectiveStage(trip); }
function whoLabel(id) { const w = WHO_COMING.find(o => o.id === id); return w ? w.label : ''; }

// Every stage change is appended here: { from, to, at, by }. by 'auto' marks a
// calendar move (EXPL-SPOT-003/005).
function withStageChange(history, from, to, by) {
  return [...(history || []), { from, to, at: Date.now(), by }];
}
function stageChangeLine(c) {
  const who = c.by === 'auto' ? 'automatically' : (c.by || 'Someone');
  return `${statusInfo(c.from).label} → ${statusInfo(c.to).label} · ${fmtDateMs(c.at)} · ${who}`;
}
// Spotlight periods: { startedAt, startedBy, stageAtStart, endedAt, endReason, replacedBy, stageAtEnd }.
function openSpotlightPeriod(trip) {
  const h = trip.spotlightHistory || [];
  const last = h[h.length - 1];
  return last && !last.endedAt ? last : null;
}
function closeSpotlightPeriod(trip, patch) {
  const h = [...(trip.spotlightHistory || [])];
  const i = h.length - 1;
  if (i >= 0 && !h[i].endedAt) h[i] = { ...h[i], endedAt: Date.now(), stageAtEnd: stageOf(trip), ...patch };
  return h;
}
function startSpotlightPeriod(trip, by) {
  return [...(trip.spotlightHistory || []), { startedAt: Date.now(), startedBy: by, stageAtStart: stageOf(trip) }];
}
const SPOT_END_LABEL = { removed: 'Taken out of spotlight', completed: 'Completed' };
function spotlightPeriodLine(p) {
  if (!p.endedAt) return `Since ${fmtDateMs(p.startedAt)} · started at ${statusInfo(p.stageAtStart).label} · Our next adventure now`;
  const how = p.endReason === 'replaced' ? `Replaced by ${p.replacedBy || 'another trip'}` : (SPOT_END_LABEL[p.endReason] || 'Ended');
  return `${fmtDateMs(p.startedAt)} – ${fmtDateMs(p.endedAt)} · ${statusInfo(p.stageAtStart).label} → ${statusInfo(p.stageAtEnd || p.stageAtStart).label} · ${how}`;
}

function bookedTotal(trip) {
  return (trip.bookings || []).reduce((sum, b) => sum + (parseCost(b.cost) || 0), 0);
}
function fundGoal(trip) { return parseCost(trip.fundGoal) || parseCost(trip.estimatedCost) || 0; }
function fundSaved(trip) { return (trip.contributions || []).reduce((sum, c) => sum + (Number(c.amount) || 0), 0); }
function avgRating(trip) {
  const vals = Object.values(trip.ratings || {}).map(Number).filter(n => n >= 1 && n <= 5);
  if (!vals.length) return null;
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length * 10) / 10;
}
function heartsOf(trip) { return Array.isArray(trip.hearts) ? trip.hearts : []; }
function everyonesIn(trip, memberUids) {
  const h = heartsOf(trip);
  return !!(memberUids && memberUids.length) && memberUids.every(uid => h.includes(uid));
}
function safeUrl(u) {
  const s = String(u || '').trim();
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}
function linkHost(u) { try { return new URL(safeUrl(u)).hostname.replace(/^www\./, ''); } catch { return 'link'; } }

// List order (EXPL-TRIP-003): Away, Getting ready, Booked, Planning, Dreaming.
const LIST_ORDER = { away: 0, prepping: 1, booked: 2, planning: 3, dreaming: 4 };
function compareTrips(a, b) {
  const sa = stageOf(a), sb = stageOf(b);
  if (LIST_ORDER[sa] !== LIST_ORDER[sb]) return (LIST_ORDER[sa] ?? 5) - (LIST_ORDER[sb] ?? 5);
  if (sa === 'dreaming') {
    const h = heartsOf(b).length - heartsOf(a).length;
    if (h) return h;
  }
  const key = sa === 'planning' || sa === 'dreaming' ? 'targetDate' : 'startDate';
  const ka = a[key] || a.targetDate || '9999', kb = b[key] || b.targetDate || '9999';
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}

// ─── Nav ──────────────────────────────────────────────────────────────────

function Nav({ tab, setTab, onAdd }) {
  return (
    <nav style={{
      position: 'sticky', top: 0, zIndex: 50,
      background: 'var(--paper)',
      borderBottom: '1px solid var(--rule-soft)',
      display: 'flex', alignItems: 'center',
      padding: '10px 16px', gap: 10,
    }}>
      <a href="../../" style={{
        fontFamily: 'var(--sans)',
        fontWeight: 700, fontSize: 12,
        color: 'var(--ink-2)', textDecoration: 'none',
        letterSpacing: '0.16em', textTransform: 'uppercase', flexShrink: 0,
      }}>← ours</a>

      <div style={{
        width: 28, height: 28, borderRadius: 0,
        background: 'var(--terracotta)', border: '1px solid var(--accent)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: 'var(--accent-ink)', fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 14,
        flexShrink: 0,
      }}>E</div>

      <span style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 17, color: 'var(--ink)', flex: 1 }}>
        Our Exploring
      </span>

      <button
        className="btn btn-terracotta btn-sm"
        onClick={onAdd}
        style={{ fontFamily: 'var(--pen)' }}
      >＋ Trip</button>
    </nav>
  );
}

// ─── Tab bar ──────────────────────────────────────────────────────────────

function TabBar({ tab, setTab }) {
  return (
    <div style={{
      display: 'flex', borderBottom: '1px solid var(--rule-soft)',
      padding: '0 16px', background: 'var(--paper)',
    }}>
      {[['trips','→ Trips'],['calendar','◻ Calendar']].map(([id, label]) => (
        <button key={id} onClick={() => setTab(id)} style={{
          padding: '8px 16px',
          border: 'none', background: 'none',
          borderBottom: tab === id ? '2px solid var(--terracotta)' : '2px solid transparent',
          fontFamily: 'var(--pen)', fontSize: 14,
          color: tab === id ? 'var(--terracotta)' : 'var(--ink-fade)',
          cursor: 'pointer', transition: 'color .12s',
        }}>{label}</button>
      ))}
    </div>
  );
}

// ─── Status badge ─────────────────────────────────────────────────────────

function StatusBadge({ status }) {
  const s = statusInfo(status);
  return (
    <span style={{
      fontFamily: 'var(--mono)', fontSize: 10,
      letterSpacing: '0.08em', textTransform: 'uppercase',
      padding: '2px 8px',
      borderRadius: 0,
      background: s.bg, border: `1px solid ${s.border}`,
      color: s.color,
    }}>{s.label}</span>
  );
}

// ─── Trip card ────────────────────────────────────────────────────────────

function chipLink(extra) {
  return {
    fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--terracotta)', textDecoration: 'none',
    padding: '2px 8px', border: '1px solid var(--terracotta)', borderRadius: 0, whiteSpace: 'nowrap', ...extra,
  };
}

function FundBar({ trip, testid }) {
  const goal = fundGoal(trip), saved = fundSaved(trip);
  if (!goal) return null;
  const pct = Math.min(100, Math.round(saved / goal * 100));
  const full = saved >= goal;
  return (
    <div data-testid={testid || 'fund-progress'} style={{ marginTop: 8 }}>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: full ? 'var(--olive)' : 'var(--ink-soft)' }}>
        {full ? `Fully funded · ${fmtCost(saved)} saved` : `${fmtCost(saved)} of ${fmtCost(goal)} saved`}
      </div>
      <div role="progressbar" aria-label="Trip fund" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
        style={{ height: 6, marginTop: 4, background: 'var(--paper-2)', border: '1px solid var(--rule-soft)' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: full ? 'var(--olive)' : 'var(--terracotta)' }} />
      </div>
    </div>
  );
}

function TripCard({ trip, onClick, uid, memberUids, onHeart }) {
  const stage = stageOf(trip);
  const d = daysUntil(trip.targetDate);
  // EXPL-TRIP-004: only trips that still need a decision are flagged.
  const urgency = d !== null && d <= 30 && !trip.startDate && (stage === 'dreaming' || stage === 'planning');
  const hearts = heartsOf(trip);
  const mine = uid && hearts.includes(uid);

  return (
    <div
      data-testid="trip-card"
      data-trip={trip.name}
      onClick={onClick}
      style={{
        border: '1px solid var(--rule-soft)',
        borderLeft: `4px solid ${urgency ? 'var(--terracotta)' : 'var(--rule-soft)'}`,
        borderRadius: 0,
        padding: '14px 14px 14px 12px',
        background: 'var(--card)',
        cursor: 'pointer',
        transition: 'background .12s',
      }}
      onMouseEnter={e => e.currentTarget.style.background = 'var(--paper-2)'}
      onMouseLeave={e => e.currentTarget.style.background = 'var(--card)'}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 18, color: 'var(--ink)', lineHeight: 1.1, flex: 1 }}>
          {trip.name}
        </div>
        <StatusBadge status={stage} />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8, alignItems: 'center' }}>
        {trip.startDate ? (
          <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)' }}>
            📅 {dateRange(trip)}
          </span>
        ) : (
          <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)' }}>
            ⏱ {durationLabel(trip.duration)}
          </span>
        )}

        {trip.startDate && (
          <a href={googleCalUrl(trip, trip.startDate)} target="_blank" rel="noopener noreferrer"
            onClick={e => e.stopPropagation()} style={chipLink()}>+ Cal</a>
        )}

        {trip.estimatedCost > 0 && (
          <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)' }}>
            💰 {fmtCost(trip.estimatedCost)}
          </span>
        )}

        {trip.targetDate && !trip.startDate && (
          <span data-testid="trip-target" style={{
            fontFamily: 'var(--mono)', fontSize: 11,
            color: urgency ? 'var(--terracotta)' : 'var(--ink-soft)',
          }}>
            🗓 by {fmt(trip.targetDate)}
            {d !== null && stage !== 'done' && (
              <span style={{ opacity: 0.7 }}> · {d < 0 ? 'overdue' : d === 0 ? 'today' : `${d}d`}</span>
            )}
          </span>
        )}

        {trip.inspirationUrl && (
          <a href={safeUrl(trip.inspirationUrl)} target="_blank" rel="noopener noreferrer" data-testid="inspiration-link"
            onClick={e => e.stopPropagation()} style={chipLink({ color: 'var(--navy)', borderColor: 'var(--navy)' })}>
            ↗ {linkHost(trip.inspirationUrl)}
          </a>
        )}
      </div>

      {stage === 'dreaming' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
          <button type="button" aria-pressed={!!mine} data-testid="heart-btn"
            onClick={e => { e.stopPropagation(); onHeart && onHeart(trip, !mine); }}
            style={{
              padding: '4px 12px', borderRadius: 0, cursor: 'pointer',
              border: `1px solid ${mine ? 'var(--terracotta)' : 'var(--rule)'}`,
              background: mine ? 'color-mix(in oklch, var(--accent) 14%, transparent)' : 'transparent',
              color: mine ? 'var(--terracotta)' : 'var(--ink-soft)', fontFamily: 'var(--pen)', fontSize: 13,
            }}>I'm in ♥</button>
          <span data-testid="heart-count" style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)' }}>
            {hearts.length} {hearts.length === 1 ? 'heart' : 'hearts'}
          </span>
          {everyonesIn(trip, memberUids) && (
            <span data-testid="everyones-in" style={{ fontFamily: 'var(--sans)', fontWeight: 800, fontSize: 11, color: 'var(--terracotta)' }}>
              Everyone's in
            </span>
          )}
        </div>
      )}

      {(trip.contributions || []).length > 0 && <FundBar trip={trip} />}

      {trip.notes && (
        <div style={{ fontFamily: 'var(--pen)', fontSize: 12, color: 'var(--ink-fade)', marginTop: 6, lineHeight: 1.4 }}>
          {trip.notes}
        </div>
      )}
    </div>
  );
}

// ─── Trip list ────────────────────────────────────────────────────────────

function TripList({ trips, hasAny, onEdit, onAdd, uid, memberUids, onHeart }) {
  if (!hasAny) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 24px', color: 'var(--ink-soft)' }}>
        <div style={{ fontSize: 36, marginBottom: 16, letterSpacing: '0.15em' }}>✈ 🚗 🥾</div>
        <div style={{ fontFamily: 'var(--hand)', fontSize: 22, marginBottom: 8 }}>Where do you want to go?</div>
        <div style={{ fontFamily: 'var(--pen)', fontSize: 14, marginBottom: 24, color: 'var(--ink-fade)' }}>
          Fly, drive, hike — add your first adventure, even if it's just a dream right now.
        </div>
        <button className="btn btn-terracotta" onClick={onAdd}>＋ Add an adventure</button>
      </div>
    );
  }
  const sorted = [...trips].sort(compareTrips);
  if (!sorted.length) return null;
  return (
    <div data-testid="trip-list" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      {sorted.map(t => (
        <TripCard key={t.id} trip={t} onClick={() => onEdit(t)} uid={uid} memberUids={memberUids} onHeart={onHeart} />
      ))}
    </div>
  );
}

// ─── Calendar view ────────────────────────────────────────────────────────

function CalendarView({ trips }) {
  const today = new Date(); today.setHours(0,0,0,0);
  const [viewDate, setViewDate] = React.useState(() => {
    const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() };
  });

  const prevMonth = () => setViewDate(v => {
    let m = v.m - 1, y = v.y;
    if (m < 0) { m = 11; y--; }
    return { y, m };
  });
  const nextMonth = () => setViewDate(v => {
    let m = v.m + 1, y = v.y;
    if (m > 11) { m = 0; y++; }
    return { y, m };
  });

  const firstDay   = new Date(viewDate.y, viewDate.m, 1).getDay();
  const daysInMo   = new Date(viewDate.y, viewDate.m + 1, 0).getDate();

  // Index trips by date string
  const tripsByDate = {};
  trips.forEach(t => {
    if (t.targetDate) {
      if (!tripsByDate[t.targetDate]) tripsByDate[t.targetDate] = [];
      tripsByDate[t.targetDate].push(t);
    }
  });

  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMo; d++) {
    const iso = `${viewDate.y}-${String(viewDate.m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    cells.push({ d, iso, trips: tripsByDate[iso] || [] });
  }

  // Upcoming trips with fit windows
  const upcoming = trips
    .filter(t => t.targetDate && stageOf(t) !== 'done' && daysUntil(t.targetDate) > 0)
    .sort((a,b) => a.targetDate < b.targetDate ? -1 : 1)
    .slice(0, 4);

  return (
    <div style={{ padding: '16px' }}>
      {/* Month navigation */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <button onClick={prevMonth} className="btn btn-ghost btn-sm">‹</button>
        <span style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 18, color: 'var(--ink)' }}>
          {MONTHS[viewDate.m]} {viewDate.y}
        </span>
        <button onClick={nextMonth} className="btn btn-ghost btn-sm">›</button>
      </div>

      {/* Day name headers */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 2, marginBottom: 4 }}>
        {DAY_NAMES.map(n => (
          <div key={n} style={{ fontFamily: 'var(--mono)', fontSize: 9, textAlign: 'center', color: 'var(--ink-fade)', letterSpacing: '0.06em', textTransform: 'uppercase', padding: '2px 0' }}>
            {n}
          </div>
        ))}
      </div>

      {/* Calendar grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 2 }}>
        {cells.map((cell, i) => {
          if (!cell) return <div key={`e${i}`} />;
          const isToday = cell.iso === today.toISOString().slice(0,10);
          const hasTrips = cell.trips.length > 0;
          const isSatSun = (i % 7 === 0) || (i % 7 === 6);

          return (
            <div key={cell.iso} style={{
              minHeight: 36, padding: '3px 2px',
              borderRadius: 0,
              background: isToday ? 'color-mix(in oklch, var(--accent) 12%, transparent)' : isSatSun ? 'var(--paper-2)' : 'transparent',
              border: isToday ? '1px solid var(--terracotta)' : '1px solid transparent',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
            }}>
              <span style={{
                fontFamily: 'var(--mono)', fontSize: 11,
                color: isToday ? 'var(--terracotta)' : 'var(--ink-soft)',
                fontWeight: isToday ? 700 : 400,
              }}>{cell.d}</span>
              {cell.trips.map((t, ti) => (
                <div key={ti} style={{
                  width: 6, height: 6, borderRadius: 0,
                  background: ['booked', 'prepping', 'away'].includes(stageOf(t)) ? 'var(--terracotta)' :
                              stageOf(t) === 'done'     ? 'var(--olive)' :
                              stageOf(t) === 'planning' ? 'var(--clay)' : 'var(--ink-fade)',
                }} />
              ))}
            </div>
          );
        })}
      </div>

      {/* Wavy divider */}
      <div className="divider-wavy" style={{ margin: '20px 0', opacity: 0.35 }} />

      {/* Fit windows */}
      {upcoming.length > 0 && (
        <div>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-fade)', marginBottom: 12 }}>
            Window finder
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {upcoming.map(trip => {
              const windows = findWindows(trip.targetDate, trip.duration, { windowType: trip.windowType, departTime: trip.departTime });
              return (
                <div key={trip.id} style={{
                  border: '1px solid var(--rule-soft)',
                  borderRadius: 0,
                  padding: '12px 14px',
                  background: 'var(--card)',
                }}>
                  <div style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 16, color: 'var(--ink)', marginBottom: 4 }}>
                    {trip.name}
                    <span style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-fade)', fontWeight: 400, marginLeft: 8 }}>
                      {durationLabel(trip.duration)} · by {fmt(trip.targetDate)}
                    </span>
                  </div>

                  {windows.length === 0 ? (
                    <div style={{ fontFamily: 'var(--pen)', fontSize: 12, color: 'var(--terracotta)' }}>
                      No windows found — target date may have passed.
                    </div>
                  ) : (
                    <>
                      <div style={{ fontFamily: 'var(--pen)', fontSize: 12, color: 'var(--ink-soft)', marginBottom: 8 }}>
                        {windows.length} potential window{windows.length !== 1 ? 's' : ''} before your target:
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {windows.map((w, wi) => (
                          <div key={wi} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink)' }}>
                              {w.label}
                              <span style={{ color: 'var(--ink-fade)', fontSize: 10, marginLeft: 6 }}>in {w.daysUntil}d</span>
                            </span>
                            <a
                              href={googleCalUrl(trip, w)}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                fontFamily: 'var(--mono)', fontSize: 10,
                                color: 'var(--terracotta)',
                                textDecoration: 'none',
                                padding: '2px 8px',
                                border: '1px solid var(--terracotta)',
                                borderRadius: 0,
                                whiteSpace: 'nowrap',
                              }}
                            >+ Cal</a>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <div style={{
            marginTop: 14, padding: '10px 14px',
            border: '1px dashed var(--rule-soft)',
            borderRadius: 0,
            fontFamily: 'var(--pen)', fontSize: 12,
            color: 'var(--ink-fade)', lineHeight: 1.5,
          }}>
            💡 "+ Cal" opens Google Calendar pre-filled with the trip dates — no login needed. Connect Google Calendar for live availability in a future update.
          </div>
        </div>
      )}

      {upcoming.length === 0 && trips.length > 0 && (
        <div style={{ textAlign: 'center', padding: '20px', color: 'var(--ink-soft)', fontFamily: 'var(--pen)', fontSize: 13 }}>
          No upcoming trips with target dates set yet.
        </div>
      )}
    </div>
  );
}

// ─── Trip sheet (add / edit) ──────────────────────────────────────────────

function TripSheet({ trip, top, children, onSave, onDelete, onClose }) {
  const isNew = !trip.id;
  const [name,       setName]       = React.useState(trip.name        || '');
  const [startDate,  setStartDate]  = React.useState(trip.startDate   || '');
  const [duration,   setDuration]   = React.useState(trip.duration    || 2);
  const [custom,     setCustom]     = React.useState(!DURATION_PRESETS.find(p => p.days === (trip.duration || 2)));
  const [target,     setTarget]     = React.useState(trip.targetDate  || '');
  const [cost,       setCost]       = React.useState(trip.estimatedCost || '');
  const [status,     setStatus]     = React.useState(trip.status      || 'dreaming');
  const [notes,      setNotes]      = React.useState(trip.notes       || '');
  // Preference fields — used by window finder now, GCal query later
  const [windowType, setWindowType] = React.useState(trip.windowType  || 'any');
  const [departTime, setDepartTime] = React.useState(trip.departTime  || 'flexible');
  const [whosComing, setWhosComing] = React.useState(trip.whosComing  || 'us');
  const [inspiration, setInspiration] = React.useState(trip.inspirationUrl || '');
  const [confirmDel, setConfirmDel] = React.useState(false);
  const [error,      setError]      = React.useState('');

  function handleSave() {
    if (!name.trim()) { setError('Give this trip a name.'); return; }
    setError('');
    const data = {
      name:          name.trim(),
      duration:      Number(duration),
      startDate:     startDate || '',
      targetDate:    target,
      estimatedCost: cost ? Number(String(cost).replace(/[^0-9.]/g,'')) : 0,
      status,
      notes:         notes.trim(),
      // Preferences (window finder + future GCal)
      windowType,
      departTime,
      whosComing,
      inspirationUrl: inspiration.trim(),
    };
    // Preserve id if editing an existing trip; omit for new trips (store assigns it)
    if (trip.id) data.id = trip.id;
    onSave(data);
  }

  return (
    <div className="modal-backdrop" style={{
      position: 'fixed', inset: 0, zIndex: 200,
      background: 'oklch(21% 0.045 262 / 0.55)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
    }}>
      <div role="dialog" aria-label={isNew ? 'New trip' : 'Edit trip'} style={{
        background: 'var(--paper)', borderTop: '5px solid var(--navy)', borderRadius: 0,
        padding: '20px 18px 32px', width: '100%', maxWidth: 500,
        maxHeight: '92vh', overflowY: 'auto',
      }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <span style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 20, color: 'var(--ink)' }}>
            {isNew ? '＋ New trip' : 'Edit trip'}
          </span>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close" style={{ fontSize: 18, lineHeight: 1 }}>✕</button>
        </div>

        {top}

        {/* Trip name */}
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontFamily: 'var(--hand)', fontSize: 15, color: 'var(--ink-soft)', display: 'block', marginBottom: 5 }}>
            Where are you going?
          </label>
          <input
            className="text-input"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="We going to Florida?"
            autoFocus={isNew}
            style={{ fontSize: 16 }}
          />
          {error && <div style={{ color: 'var(--terracotta)', fontFamily: 'var(--mono)', fontSize: 11, marginTop: 4 }}>{error}</div>}
        </div>

        {/* Trip dates */}
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontFamily: 'var(--hand)', fontSize: 15, color: 'var(--ink-soft)', display: 'block', marginBottom: 5 }}>
            When are you going?{' '}
            <span style={{ fontFamily: 'var(--pen)', fontWeight: 400, fontSize: 12, opacity: 0.5 }}>optional</span>
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input
              type="date"
              className="text-input"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              style={{ fontFamily: 'var(--mono)', flex: 1 }}
            />
            {startDate && duration && (
              <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-soft)', whiteSpace: 'nowrap' }}>
                → {fmt(addDays(startDate, duration))}
              </span>
            )}
          </div>
          {startDate && (
            <a
              href={googleCalUrl({ name: name || 'Our trip', duration: Number(duration), estimatedCost: cost, whosComing, notes, departTime }, startDate)}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                marginTop: 8, padding: '6px 14px',
                border: '1px solid var(--terracotta)',
                borderRadius: 0,
                background: 'color-mix(in oklch, var(--accent) 8%, transparent)',
                fontFamily: 'var(--pen)', fontSize: 13,
                color: 'var(--terracotta)', textDecoration: 'none',
              }}
            >
              📅 Add to Google Calendar
            </a>
          )}
        </div>

        {/* Duration */}
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontFamily: 'var(--hand)', fontSize: 15, color: 'var(--ink-soft)', display: 'block', marginBottom: 8 }}>
            Time commitment
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {DURATION_PRESETS.map(p => (
              <button
                key={p.days}
                onClick={() => { setDuration(p.days); setCustom(false); }}
                style={{
                  padding: '5px 12px',
                  border: `1px solid ${!custom && duration === p.days ? 'var(--terracotta)' : 'var(--rule)'}`,
                  borderRadius: 0,
                  background: !custom && duration === p.days ? 'color-mix(in oklch, var(--accent) 12%, transparent)' : 'transparent',
                  fontFamily: 'var(--pen)', fontSize: 13,
                  color: !custom && duration === p.days ? 'var(--terracotta)' : 'var(--ink-soft)',
                  cursor: 'pointer',
                }}
              >{p.label}</button>
            ))}
            <button
              onClick={() => setCustom(true)}
              style={{
                padding: '5px 12px',
                border: `1px solid ${custom ? 'var(--terracotta)' : 'var(--rule)'}`,
                borderRadius: 0,
                background: custom ? 'color-mix(in oklch, var(--accent) 12%, transparent)' : 'transparent',
                fontFamily: 'var(--pen)', fontSize: 13,
                color: custom ? 'var(--terracotta)' : 'var(--ink-soft)',
                cursor: 'pointer',
              }}
            >Custom</button>
          </div>
          {custom && (
            <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="number" min="1" max="60"
                className="text-input"
                value={duration}
                onChange={e => setDuration(e.target.value)}
                style={{ width: 64 }}
              />
              <span style={{ fontFamily: 'var(--pen)', fontSize: 13, color: 'var(--ink-soft)' }}>days</span>
            </div>
          )}
        </div>

        {/* ── What are we thinking? ─────────────────────────── */}
        <div style={{
          margin: '4px -18px 16px',
          padding: '16px 18px',
          background: 'var(--paper-2)',
          borderTop: '1px solid var(--rule-soft)',
          borderBottom: '1px solid var(--rule-soft)',
        }}>
          <div style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 17, color: 'var(--ink)', marginBottom: 14 }}>
            What are we thinking?
          </div>

          {/* When works? */}
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-fade)', marginBottom: 8 }}>
              When works for us?
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {WINDOW_TYPES.map(opt => (
                <button key={opt.id} onClick={() => setWindowType(opt.id)} style={{
                  display: 'flex', alignItems: 'center', gap: 5,
                  padding: '6px 12px',
                  border: `1px solid ${windowType === opt.id ? 'var(--terracotta)' : 'var(--rule)'}`,
                  borderRadius: 0,
                  background: windowType === opt.id ? 'color-mix(in oklch, var(--accent) 14%, transparent)' : 'var(--card)',
                  fontFamily: 'var(--pen)', fontSize: 13,
                  color: windowType === opt.id ? 'var(--terracotta)' : 'var(--ink-soft)',
                  cursor: 'pointer', transition: 'all .1s',
                }}>
                  <span>{opt.emoji}</span> {opt.label}
                </button>
              ))}
            </div>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-fade)', marginTop: 5 }}>
              {WINDOW_TYPES.find(o => o.id === windowType)?.hint}
            </div>
          </div>

          {/* Leaving when? */}
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-fade)', marginBottom: 8 }}>
              Leaving when?
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {DEPART_TIMES.map(opt => (
                <button key={opt.id} onClick={() => setDepartTime(opt.id)} style={{
                  display: 'flex', alignItems: 'center', gap: 5,
                  padding: '6px 12px',
                  border: `1px solid ${departTime === opt.id ? 'var(--terracotta)' : 'var(--rule)'}`,
                  borderRadius: 0,
                  background: departTime === opt.id ? 'color-mix(in oklch, var(--accent) 14%, transparent)' : 'var(--card)',
                  fontFamily: 'var(--pen)', fontSize: 13,
                  color: departTime === opt.id ? 'var(--terracotta)' : 'var(--ink-soft)',
                  cursor: 'pointer', transition: 'all .1s',
                }}>
                  <span>{opt.emoji}</span> {opt.label}
                </button>
              ))}
            </div>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-fade)', marginTop: 5 }}>
              Stored for calendar matching — helps when Google Calendar is connected
            </div>
          </div>

          {/* Who's coming? */}
          <div>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-fade)', marginBottom: 8 }}>
              Who's coming?
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {WHO_COMING.map(opt => (
                <button key={opt.id} onClick={() => setWhosComing(opt.id)} style={{
                  display: 'flex', alignItems: 'center', gap: 5,
                  padding: '6px 12px',
                  border: `1px solid ${whosComing === opt.id ? 'var(--terracotta)' : 'var(--rule)'}`,
                  borderRadius: 0,
                  background: whosComing === opt.id ? 'color-mix(in oklch, var(--accent) 14%, transparent)' : 'var(--card)',
                  fontFamily: 'var(--pen)', fontSize: 13,
                  color: whosComing === opt.id ? 'var(--terracotta)' : 'var(--ink-soft)',
                  cursor: 'pointer', transition: 'all .1s',
                }}>
                  <span>{opt.emoji}</span> {opt.label}
                </button>
              ))}
            </div>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-fade)', marginTop: 5 }}>
              When Google Calendar connects, we'll check the right calendars automatically
            </div>
          </div>
        </div>

        {/* Target date */}
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontFamily: 'var(--hand)', fontSize: 15, color: 'var(--ink-soft)', display: 'block', marginBottom: 5 }}>
            Complete by
          </label>
          <input
            type="date"
            className="text-input"
            value={target}
            onChange={e => setTarget(e.target.value)}
            style={{ fontFamily: 'var(--mono)' }}
          />
          <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-fade)', marginTop: 4 }}>
            "I want to take this trip before..." — helps find available windows.
          </div>
        </div>

        {/* Estimated cost */}
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontFamily: 'var(--hand)', fontSize: 15, color: 'var(--ink-soft)', display: 'block', marginBottom: 5 }}>
            Estimated cost
          </label>
          <div style={{ position: 'relative' }}>
            <span style={{
              position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)',
              fontFamily: 'var(--mono)', fontSize: 14, color: 'var(--ink-soft)',
            }}>$</span>
            <input
              type="number" min="0"
              className="text-input"
              value={cost}
              onChange={e => setCost(e.target.value)}
              placeholder="0"
              style={{ paddingLeft: 22 }}
            />
          </div>
        </div>

        {/* Status */}
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontFamily: 'var(--hand)', fontSize: 15, color: 'var(--ink-soft)', display: 'block', marginBottom: 8 }}>
            Status
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {STATUSES.filter(s => SHEET_STATUSES.includes(s.id)).map(s => (
              <button key={s.id} onClick={() => setStatus(s.id)} style={{
                padding: '5px 12px',
                border: `1px solid ${status === s.id ? 'var(--terracotta)' : 'var(--rule)'}`,
                borderRadius: 0,
                background: status === s.id ? 'color-mix(in oklch, var(--accent) 12%, transparent)' : 'transparent',
                fontFamily: 'var(--pen)', fontSize: 13,
                color: status === s.id ? 'var(--terracotta)' : 'var(--ink-soft)',
                cursor: 'pointer',
              }}>{s.label}</button>
            ))}
          </div>
          {(status === 'prepping' || status === 'away') && (
            <div data-testid="calendar-stage" style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-fade)', marginTop: 6 }}>
              Now {statusInfo(status).label} · follows the trip's dates
            </div>
          )}
        </div>

        {/* Inspiration link (EXPL-DRM-001) */}
        <div style={{ marginBottom: 16 }}>
          <label htmlFor="trip-inspiration" style={{ fontFamily: 'var(--hand)', fontSize: 15, color: 'var(--ink-soft)', display: 'block', marginBottom: 5 }}>
            Inspiration link{' '}
            <span style={{ fontFamily: 'var(--pen)', fontWeight: 400, fontSize: 12, opacity: 0.5 }}>optional</span>
          </label>
          <input id="trip-inspiration" className="text-input" type="url" value={inspiration}
            onChange={e => setInspiration(e.target.value)} placeholder="A post or article that got us dreaming" />
        </div>

        {/* Notes */}
        <div style={{ marginBottom: 22 }}>
          <label style={{ fontFamily: 'var(--hand)', fontSize: 15, color: 'var(--ink-soft)', display: 'block', marginBottom: 5 }}>
            Notes / things to do
          </label>
          <textarea
            className="ingredient-textarea"
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Places to visit, restaurants, must-see spots..."
            style={{ minHeight: 90 }}
          />
        </div>

        {/* Actions */}
        {children}
        <button className="btn btn-terracotta" style={{ width: '100%', justifyContent: 'center', fontSize: 15, padding: '10px' }} onClick={handleSave}>
          {isNew ? 'Add trip ✈' : 'Save changes'}
        </button>

        {!isNew && (
          <div style={{ marginTop: 12 }}>
            {!confirmDel ? (
              <button className="btn btn-ghost btn-sm" style={{ width: '100%', justifyContent: 'center', color: 'var(--ink-fade)' }} onClick={() => setConfirmDel(true)}>
                Delete trip
              </button>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-ghost btn-sm" style={{ flex: 1, justifyContent: 'center', color: 'var(--terracotta)', borderColor: 'var(--terracotta)' }} onClick={() => onDelete(trip.id)}>
                  Yes, delete
                </button>
                <button className="btn btn-ghost btn-sm" style={{ flex: 1, justifyContent: 'center' }} onClick={() => setConfirmDel(false)}>
                  Keep it
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Shared bits for the spotlight card and the trip sheet ────────────────

const fieldSty = {
  border: '1px solid var(--rule)', borderRadius: 0, padding: '9px 11px',
  fontFamily: 'var(--pen)', fontSize: 16, color: 'var(--ink)', background: 'var(--card)',
  outline: 'none', width: '100%', minWidth: 0,
};
const quietBtn = {
  background: 'none', border: 'none', padding: '4px 2px', cursor: 'pointer',
  fontFamily: 'var(--pen)', fontSize: 12, color: 'var(--ink-soft)', textDecoration: 'underline',
};
const smallLabel = {
  fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '0.12em',
  textTransform: 'uppercase', color: 'var(--ink-fade)', display: 'block', marginBottom: 6,
};
const outlineBtn = {
  padding: '0 14px', minHeight: 38, border: '1px solid var(--ink-soft)', borderRadius: 0, background: 'transparent',
  color: 'var(--ink)', fontFamily: 'var(--pen)', fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap',
};
const errSty = { color: 'var(--terracotta)', fontFamily: 'var(--mono)', fontSize: 11, marginTop: 6 };
const sectionSty = { marginBottom: 18, paddingTop: 14, borderTop: '1px solid var(--rule-soft)' };
const sectionTitle = { fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 17, color: 'var(--ink)', marginBottom: 10 };

function CostCompare({ trip, testid }) {
  const est = parseCost(trip.estimatedCost), booked = bookedTotal(trip);
  if (!est || !booked) return null;
  const over = booked > est;
  return (
    <div data-testid={testid || 'booking-costs'} style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-soft)', marginTop: 8 }}>
      {fmtCost(est)} est. → <span data-testid="booked-total" style={{ color: over ? 'var(--terracotta)' : 'var(--olive)', fontWeight: 700 }}>{fmtCost(booked)} booked</span> ({pctDiff(est, booked)})
    </div>
  );
}

// ─── Bookings (EXPL-SPOT-006) ─────────────────────────────────────────────

const EMPTY_BOOKING = { type: 'stay', name: '', date: '', code: '', cost: '', link: '', confirmed: false };

function CopyCode({ code }) {
  const [state, setState] = React.useState('');
  function copy(e) {
    e.stopPropagation();
    const done = ok => { setState(ok ? 'ok' : 'fail'); setTimeout(() => setState(''), 2000); };
    try {
      navigator.clipboard.writeText(code).then(() => done(true), () => done(false));
    } catch { done(false); }
  }
  return (
    <button type="button" onClick={copy} aria-label={`Copy code ${code}`} style={{ ...quietBtn, textDecoration: 'none', color: state === 'ok' ? 'var(--olive)' : 'var(--terracotta)' }}>
      {state === 'ok' ? '✓ Copied' : state === 'fail' ? 'Copy failed' : 'Copy'}
    </button>
  );
}

function BookingsEditor({ trip, onChange }) {
  const bookings = trip.bookings || [];
  const [draft, setDraft] = React.useState(null); // null | booking being added/edited
  const [error, setError] = React.useState('');

  function save() {
    if (!draft.name.trim()) { setError('Give the booking a name.'); return; }
    const clean = {
      id: draft.id || generateId(), type: draft.type, name: draft.name.trim(), date: draft.date || '',
      code: (draft.code || '').trim(), cost: parseCost(draft.cost), link: (draft.link || '').trim(), confirmed: !!draft.confirmed,
    };
    onChange(draft.id ? bookings.map(b => b.id === draft.id ? clean : b) : [...bookings, clean]);
    setDraft(null); setError('');
  }
  const set = (k, v) => setDraft(d => ({ ...d, [k]: v }));

  return (
    <div data-testid="bookings">
      {bookings.length === 0 && !draft && (
        <div style={{ fontFamily: 'var(--pen)', fontSize: 13, color: 'var(--ink-fade)' }}>No bookings yet.</div>
      )}
      {bookings.map(b => (
        <div key={b.id} data-testid="booking-row" style={{ padding: '8px 0', borderBottom: '1px solid var(--rule-soft)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" id={`bk-${b.id}`} checked={!!b.confirmed} aria-label={`${b.name} confirmed`}
              onChange={() => onChange(bookings.map(x => x.id === b.id ? { ...x, confirmed: !x.confirmed } : x))}
              style={{ width: 18, height: 18, margin: 0, accentColor: 'var(--olive)', flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 0, fontFamily: 'var(--pen)', fontSize: 14, color: 'var(--ink)' }}>
              <span style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-fade)', marginRight: 6, textTransform: 'uppercase' }}>
                {(BOOKING_TYPES.find(t => t.id === b.type) || BOOKING_TYPES[3]).label}
              </span>
              {b.link ? <a href={safeUrl(b.link)} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ink)' }}>{b.name}</a> : b.name}
            </span>
            <button type="button" onClick={() => { setDraft({ ...EMPTY_BOOKING, ...b, cost: b.cost || '' }); setError(''); }} style={quietBtn}>Edit</button>
            <button type="button" aria-label={`Remove booking ${b.name}`} onClick={() => onChange(bookings.filter(x => x.id !== b.id))} style={{ ...quietBtn, textDecoration: 'none', fontSize: 14 }}>✕</button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 12px', marginTop: 4, paddingLeft: 26, fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)' }}>
            {b.date && <span>{fmt(b.date)}</span>}
            {b.code && <span>Code <strong style={{ color: 'var(--ink)' }}>{b.code}</strong> <CopyCode code={b.code} /></span>}
            {parseCost(b.cost) && <span>{fmtCost(b.cost)}</span>}
            <span style={{ color: b.confirmed ? 'var(--olive)' : 'var(--terracotta)' }}>{b.confirmed ? 'Confirmed' : 'Not confirmed yet'}</span>
          </div>
        </div>
      ))}

      {draft ? (
        <div data-testid="booking-form" style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 8 }}>
          <div>
            <label style={smallLabel} htmlFor="bk-type">Type</label>
            <select id="bk-type" style={fieldSty} value={draft.type} onChange={e => set('type', e.target.value)}>
              {BOOKING_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label style={smallLabel} htmlFor="bk-date">Date</label>
            <input id="bk-date" style={fieldSty} type="date" value={draft.date} onChange={e => set('date', e.target.value)} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={smallLabel} htmlFor="bk-name">Booking name</label>
            <input id="bk-name" style={fieldSty} value={draft.name} placeholder="Beach house" onChange={e => set('name', e.target.value)} />
          </div>
          <div>
            <label style={smallLabel} htmlFor="bk-code">Confirmation code</label>
            <input id="bk-code" style={fieldSty} value={draft.code} onChange={e => set('code', e.target.value)} />
          </div>
          <div>
            <label style={smallLabel} htmlFor="bk-cost">Cost ($)</label>
            <input id="bk-cost" style={fieldSty} type="number" min="0" value={draft.cost} onChange={e => set('cost', e.target.value)} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={smallLabel} htmlFor="bk-link">Link</label>
            <input id="bk-link" style={fieldSty} type="url" value={draft.link} onChange={e => set('link', e.target.value)} />
          </div>
          <label style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--pen)', fontSize: 14, color: 'var(--ink)' }}>
            <input type="checkbox" checked={!!draft.confirmed} onChange={e => set('confirmed', e.target.checked)} style={{ width: 18, height: 18, margin: 0, accentColor: 'var(--olive)' }} />
            Confirmed
          </label>
          {error && <div role="alert" style={{ ...errSty, gridColumn: '1 / -1', marginTop: 0 }}>{error}</div>}
          <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8 }}>
            <button type="button" onClick={save} style={{ ...outlineBtn, background: 'var(--navy)', color: 'var(--paper)', borderColor: 'var(--navy)' }}>Save booking</button>
            <button type="button" onClick={() => { setDraft(null); setError(''); }} style={outlineBtn}>Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setDraft({ ...EMPTY_BOOKING })} style={{ ...outlineBtn, marginTop: 10 }}>＋ Add a booking</button>
      )}
      <CostCompare trip={trip} />
    </div>
  );
}

// ─── Prep checklist (EXPL-SPOT-007) ───────────────────────────────────────

function PrepList({ items, onChange, testid }) {
  const [text, setText] = React.useState('');
  function add() {
    const t = text.trim();
    if (!t) return;
    onChange([...items, { id: generateId(), text: t, done: false }]);
    setText('');
  }
  return (
    <div data-testid={testid || 'prep-list'}>
      {items.map(it => (
        <div key={it.id} data-testid="prep-row" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--rule-soft)' }}>
          <input type="checkbox" id={`${testid || 'prep'}-${it.id}`} checked={!!it.done}
            onChange={() => onChange(items.map(x => x.id === it.id ? { ...x, done: !x.done } : x))}
            style={{ width: 18, height: 18, margin: 0, accentColor: 'var(--olive)', flexShrink: 0 }} />
          <label htmlFor={`${testid || 'prep'}-${it.id}`} style={{ flex: 1, minWidth: 0, fontFamily: 'var(--pen)', fontSize: 14, color: it.done ? 'var(--ink-fade)' : 'var(--ink)', textDecoration: it.done ? 'line-through' : 'none' }}>{it.text}</label>
          <button type="button" onClick={() => onChange(items.filter(x => x.id !== it.id))} aria-label={`Remove ${it.text}`} style={{ ...quietBtn, textDecoration: 'none', fontSize: 14 }}>✕</button>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <input style={fieldSty} aria-label="New checklist item" placeholder="Add an item…" value={text}
          onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
        <button type="button" onClick={add} style={outlineBtn}>Add</button>
      </div>
    </div>
  );
}
function usualPrepItems(meta) {
  return meta.usualPrep === null || meta.usualPrep === undefined
    ? STARTER_PREP.map((text, i) => ({ id: `starter-${i}`, text, done: false }))
    : meta.usualPrep;
}
function prepCount(items) {
  const done = items.filter(i => i.done).length;
  return `${done} of ${items.length} done`;
}

// ─── Trip fund (EXPL-FUND-001) ────────────────────────────────────────────

function TripFund({ trip, by, onChange }) {
  const [amount, setAmount] = React.useState('');
  const [goal, setGoal] = React.useState(trip.fundGoal || '');
  const [error, setError] = React.useState('');
  const contributions = trip.contributions || [];
  React.useEffect(() => { setGoal(trip.fundGoal || ''); }, [trip.id, trip.fundGoal]);

  function add() {
    const n = Number(amount);
    if (!amount || !isFinite(n) || n <= 0) { setError('Enter an amount above $0.'); return; }
    onChange({ contributions: [...contributions, { id: generateId(), amount: Math.round(n * 100) / 100, by, at: Date.now() }] });
    setAmount(''); setError('');
  }
  function commitGoal() {
    const v = parseCost(goal);
    if (v !== parseCost(trip.fundGoal)) onChange({ fundGoal: v });
  }
  return (
    <div data-testid="trip-fund">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)' }}>
        <label htmlFor={`fund-goal-${trip.id}`}>Goal $</label>
        <input id={`fund-goal-${trip.id}`} data-testid="fund-goal" style={{ ...fieldSty, maxWidth: 120, fontSize: 14, padding: '6px 8px' }} type="number" min="0"
          placeholder={parseCost(trip.estimatedCost) ? String(parseCost(trip.estimatedCost)) : '0'} value={goal}
          onChange={e => setGoal(e.target.value)} onBlur={commitGoal} />
        {!parseCost(trip.fundGoal) && parseCost(trip.estimatedCost) && <span>(the estimate)</span>}
      </div>
      <div data-testid="fund-goal-value" style={{ display: 'none' }}>{fundGoal(trip)}</div>
      <FundBar trip={trip} testid="fund-status" />
      {contributions.map(c => (
        <div key={c.id} data-testid="contribution-row" style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)', padding: '4px 0' }}>
          <span style={{ flex: 1 }}>{fmtCost(c.amount)} · {c.by || 'Someone'} · {fmtDateMs(c.at)}</span>
          <button type="button" aria-label={`Remove contribution ${fmtCost(c.amount)}`} onClick={() => onChange({ contributions: contributions.filter(x => x.id !== c.id) })} style={{ ...quietBtn, textDecoration: 'none', fontSize: 14 }}>✕</button>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <input style={fieldSty} type="number" min="0" aria-label="Amount put aside" placeholder="Put aside $…" value={amount}
          onChange={e => setAmount(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
        <button type="button" onClick={add} style={outlineBtn}>Add to fund</button>
      </div>
      {error && <div role="alert" style={errSty}>{error}</div>}
    </div>
  );
}

// ─── Moments (EXPL-SPOT-008) ──────────────────────────────────────────────

function MomentComposer({ onAdd }) {
  const [text, setText] = React.useState('');
  const [error, setError] = React.useState('');
  function add() {
    const t = text.trim();
    if (!t) return;
    if (t.length > MOMENT_MAX) { setError(`Keep a moment to ${MOMENT_MAX} characters (this one is ${t.length}).`); return; }
    onAdd(t); setText(''); setError('');
  }
  return (
    <div>
      <div style={{ display: 'flex', gap: 8 }}>
        <input style={fieldSty} aria-label="Add a moment" placeholder="Add a moment…" value={text}
          onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
        <button type="button" onClick={add} style={outlineBtn}>Add</button>
      </div>
      {error && <div role="alert" style={errSty}>{error}</div>}
    </div>
  );
}
function MomentsList({ moments, testid }) {
  const sorted = [...(moments || [])].sort((a, b) => (b.at || 0) - (a.at || 0));
  if (!sorted.length) return null;
  return (
    <ul data-testid={testid || 'moments'} style={{ listStyle: 'none', margin: '10px 0 0', padding: 0 }}>
      {sorted.map(m => (
        <li key={m.id} data-testid="moment" style={{ padding: '6px 0', borderBottom: '1px solid var(--rule-soft)' }}>
          <div style={{ fontFamily: 'var(--pen)', fontSize: 14, color: 'var(--ink)' }}>{m.text}</div>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-fade)' }}>{m.by || 'Someone'} · {fmtDateMs(m.at)}</div>
        </li>
      ))}
    </ul>
  );
}

// ─── Trip track: the six stages (EXPL-SPOT-002/003) ───────────────────────

function TripTrack({ stage }) {
  const at = T.STAGES.indexOf(stage || 'dreaming');
  return (
    <ol data-testid="trip-track" style={{ listStyle: 'none', margin: '16px 0 0', padding: 0, display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 4 }}>
      {T.STAGES.map((s, i) => {
        const state = stage === 'done' || i < at ? 'passed' : i === at ? 'current' : 'ahead';
        return (
          <li key={s} data-stage={s} data-state={state} aria-current={state === 'current' ? 'step' : undefined} style={{ minWidth: 0 }}>
            <div style={{
              height: 6,
              background: state === 'ahead' ? 'transparent' : 'var(--accent)',
              border: '1px solid ' + (state === 'ahead' ? 'color-mix(in oklch, var(--paper) 45%, transparent)' : 'var(--accent)'),
              opacity: state === 'passed' ? 0.55 : 1,
            }} />
            <div style={{
              marginTop: 6, fontFamily: 'var(--sans)', fontSize: 10, lineHeight: 1.15, overflowWrap: 'anywhere',
              fontWeight: state === 'current' ? 800 : 500,
              color: state === 'ahead' ? 'color-mix(in oklch, var(--paper) 60%, transparent)' : 'var(--paper)',
            }}>{statusInfo(s).label}</div>
          </li>
        );
      })}
    </ol>
  );
}

// ─── Spotlight card: our next adventure ───────────────────────────────────

const spotShell = {
  margin: '14px 16px 4px', padding: '18px 18px 20px',
  background: 'var(--navy)', color: 'var(--paper)', borderTop: '6px solid var(--accent)',
};
const spotEyebrow = { fontFamily: 'var(--sans)', fontWeight: 800, fontSize: 12, letterSpacing: '0.04em', color: 'var(--accent)' };
const spotTitle = { fontFamily: 'var(--hand)', fontWeight: 800, fontSize: 'clamp(24px, 6vw, 32px)', lineHeight: 1.08, margin: '6px 0 6px', color: 'var(--paper)' };
const spotMeta = { fontFamily: 'var(--mono)', fontSize: 12, color: 'color-mix(in oklch, var(--paper) 78%, transparent)', display: 'flex', flexWrap: 'wrap', gap: '2px 14px' };
const stepPanel = { marginTop: 18, padding: 14, background: 'var(--paper)', color: 'var(--ink)' };
const stepTitle = { fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 17, color: 'var(--ink)', marginBottom: 10 };
function primaryBtn(enabled) {
  return {
    width: '100%', marginTop: 14, padding: '12px', borderRadius: 0, border: 'none',
    background: 'var(--accent)', color: 'var(--accent-ink, #fff)',
    fontFamily: 'var(--sans)', fontWeight: 800, fontSize: 14,
    cursor: enabled ? 'pointer' : 'default', opacity: enabled ? 1 : 0.4,
  };
}

function SpotlightCard({ trip, by, meta, onOpen, onPatch, onAdvance, onSaveUsual }) {
  const stage = stageOf(trip);
  const times = (trip.spotlightHistory || []).length;
  const countdown = T.countdownLabel(trip);
  const bookings = trip.bookings || [];
  const confirmed = bookings.filter(b => b.confirmed);
  const prep = trip.prep || [];
  const today = T.today();

  const [estimate, setEstimate] = React.useState(trip.estimatedCost || '');
  React.useEffect(() => { setEstimate(trip.estimatedCost || ''); }, [trip.id, trip.estimatedCost]);

  const ready =
    stage === 'dreaming' ? !!trip.targetDate :
    stage === 'planning' ? !!trip.startDate && confirmed.length > 0 :
    false;
  const windows = stage === 'planning' && trip.targetDate
    ? findWindows(trip.targetDate, Number(trip.duration) || 1, { windowType: trip.windowType, departTime: trip.departTime }).slice(0, 3)
    : [];

  function commitEstimate() {
    const v = parseCost(estimate);
    if (v !== parseCost(trip.estimatedCost)) onPatch({ estimatedCost: v || 0 });
  }

  return (
    <section data-testid="spotlight-card" aria-label="Our next adventure" style={spotShell}>
      <div role="button" tabIndex={0} aria-label={`Open ${trip.name}`} onClick={onOpen} onKeyDown={e => { if (e.key === 'Enter') onOpen(); }} style={{ cursor: 'pointer' }}>
        <div style={spotEyebrow}>
          ✈ Our next adventure{times > 1 ? <span data-testid="spotlight-return"> · Back in the spotlight · {ordinal(times)} time</span> : null}
        </div>
        {countdown && (
          <div data-testid="spotlight-countdown" style={{ fontFamily: 'var(--sans)', fontWeight: 900, fontSize: 'clamp(30px, 9vw, 44px)', lineHeight: 1, marginTop: 10, color: 'var(--paper)' }}>
            {countdown}
          </div>
        )}
        <h2 style={spotTitle}>{trip.name}</h2>
        <div style={spotMeta}>
          {trip.whosComing && <span>{whoLabel(trip.whosComing)}</span>}
          {trip.startDate
            ? <span data-testid="spotlight-dates">{dateRange(trip)}</span>
            : trip.targetDate ? <span data-testid="spotlight-dates">by {T.fmtDay(trip.targetDate)}</span> : null}
        </div>
      </div>

      <TripTrack stage={stage} />

      <div style={stepPanel} data-testid="spotlight-step">
        {stage === 'dreaming' && (
          <>
            <div style={stepTitle}>Next: when should this happen by?</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 10 }}>
              <div>
                <label style={smallLabel} htmlFor="spot-target">Complete by</label>
                <input id="spot-target" style={fieldSty} type="date" value={trip.targetDate || ''} onChange={e => onPatch({ targetDate: e.target.value })} />
              </div>
              <div>
                <label style={smallLabel} htmlFor="spot-who">Who's coming</label>
                <select id="spot-who" style={fieldSty} value={trip.whosComing || 'us'} onChange={e => onPatch({ whosComing: e.target.value })}>
                  {WHO_COMING.map(w => <option key={w.id} value={w.id}>{w.label}</option>)}
                </select>
              </div>
            </div>
          </>
        )}

        {stage === 'planning' && (
          <>
            <div style={stepTitle}>Next: pick dates and a budget</div>
            {trip.startDate && (
              <div data-testid="spotlight-chosen-dates" style={{ fontFamily: 'var(--pen)', fontSize: 14, marginBottom: 10 }}>
                Dates: <strong>{dateRange(trip)}</strong>
              </div>
            )}
            {windows.length > 0 ? (
              <div data-testid="spotlight-windows" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                {windows.map(w => (
                  <div key={w.start} data-testid="spotlight-window" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontFamily: 'var(--mono)', fontSize: 12 }}>{w.label} <span style={{ color: 'var(--ink-fade)', fontSize: 10 }}>in {w.daysUntil}d</span></span>
                    <button type="button" onClick={() => onPatch({ startDate: w.start })}
                      style={{ ...outlineBtn, minHeight: 30, borderColor: trip.startDate === w.start ? 'var(--olive)' : 'var(--ink-soft)' }}>
                      {trip.startDate === w.start ? '✓ These dates' : 'These dates'}
                    </button>
                  </div>
                ))}
              </div>
            ) : !trip.startDate && (
              <div style={{ fontFamily: 'var(--pen)', fontSize: 13, color: 'var(--ink-fade)', marginBottom: 12 }}>
                {trip.targetDate ? 'No windows before the target date. Set dates in the trip.' : 'Set a "complete by" date in the trip to see windows.'}
              </div>
            )}
            <label style={smallLabel} htmlFor="spot-estimate">Estimated cost ($)</label>
            <input id="spot-estimate" style={{ ...fieldSty, maxWidth: 200 }} type="number" min="0" placeholder="0" value={estimate}
              onChange={e => setEstimate(e.target.value)} onBlur={commitEstimate} />
            <div style={{ ...smallLabel, marginTop: 14 }}>Bookings</div>
            <BookingsEditor trip={trip} onChange={bs => onPatch({ bookings: bs })} />
            <div style={{ ...smallLabel, marginTop: 14 }}>Trip fund</div>
            <TripFund trip={trip} by={by} onChange={onPatch} />
          </>
        )}

        {stage === 'booked' && (
          <>
            <div style={stepTitle}>Next: get everything confirmed</div>
            <div data-testid="booking-summary" style={{ fontFamily: 'var(--pen)', fontSize: 14, marginBottom: 8 }}>
              {bookings.length ? `${confirmed.length} of ${bookings.length} confirmed` : 'No bookings yet'}
              {bookings.some(b => !b.confirmed) && (
                <div data-testid="still-to-confirm" style={{ color: 'var(--terracotta)', marginTop: 2 }}>
                  Still to confirm: {bookings.filter(b => !b.confirmed).map(b => b.name).join(', ')}
                </div>
              )}
            </div>
            <BookingsEditor trip={trip} onChange={bs => onPatch({ bookings: bs })} />
            <div style={{ ...smallLabel, marginTop: 14 }}>Trip fund</div>
            <TripFund trip={trip} by={by} onChange={onPatch} />
          </>
        )}

        {stage === 'prepping' && (
          <>
            <div style={stepTitle}>Next: get ready to go</div>
            {prep.length === 0 ? (
              <button type="button" onClick={() => onPatch({ prep: usualPrepItems(meta).map(i => ({ id: generateId(), text: i.text, done: false })) })}
                style={{ ...outlineBtn, marginBottom: 10 }}>Start from our usual list</button>
            ) : (
              <div data-testid="prep-count" style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-soft)', marginBottom: 6 }}>{prepCount(prep)}</div>
            )}
            <PrepList items={prep} onChange={items => onPatch({ prep: items })} />
            <div style={{ ...smallLabel, marginTop: 14 }}>Trip fund</div>
            <TripFund trip={trip} by={by} onChange={onPatch} />
          </>
        )}

        {stage === 'away' && (
          <>
            <div data-testid="day-of-trip" style={stepTitle}>Day {T.dayOfTrip(trip)} of {T.tripLength(trip)}</div>
            <div style={smallLabel}>Today</div>
            <div data-testid="today-bookings" style={{ fontFamily: 'var(--pen)', fontSize: 14, marginBottom: 12 }}>
              {bookings.filter(b => b.date === today).length
                ? bookings.filter(b => b.date === today).map(b => (
                    <div key={b.id}>{b.name}{b.code ? <span style={{ fontFamily: 'var(--mono)', fontSize: 11 }}> · {b.code} <CopyCode code={b.code} /></span> : null}</div>
                  ))
                : 'Nothing booked today'}
            </div>
            <MomentComposer onAdd={text => onPatch({ moments: [...(trip.moments || []), { id: generateId(), text, by, at: Date.now() }] })} />
            <MomentsList moments={trip.moments} />
          </>
        )}

        {(stage === 'dreaming' || stage === 'planning') && (
          <button type="button" onClick={() => ready && onAdvance()} disabled={!ready} style={primaryBtn(ready)}>
            {stage === 'dreaming' ? 'Start planning' : "We're booked!"}
          </button>
        )}
      </div>
    </section>
  );
}

// ─── Welcome home (EXPL-SPOT-009) ─────────────────────────────────────────

function WelcomeHomeCard({ trip, uid, onPatch, onPickNext, onDismiss, canPickNext }) {
  const [actual, setActual] = React.useState(trip.actualCost || '');
  const mine = (trip.ratings || {})[uid];
  const goBack = (trip.goBack || {})[uid];
  const avg = avgRating(trip);
  const est = parseCost(trip.estimatedCost), act = parseCost(trip.actualCost);
  function commit() {
    const v = parseCost(actual);
    if (v !== parseCost(trip.actualCost)) onPatch({ actualCost: v });
  }
  return (
    <section data-testid="welcome-card" aria-label="Welcome home" style={spotShell}>
      <div style={spotEyebrow}>✈ Welcome home</div>
      <h2 style={spotTitle}>{trip.name}</h2>
      <div style={spotMeta}>
        <span data-testid="days-away">{daysLabel(T.tripLength(trip))} away</span>
        {trip.startDate && <span>{dateRange(trip)}</span>}
        {avg !== null && <span data-testid="avg-rating">★ {avg}</span>}
      </div>
      <TripTrack stage="done" />
      <div style={stepPanel}>
        <MomentsList moments={trip.moments} />
        <CostCompare trip={trip} />
        <label style={{ ...smallLabel, marginTop: 12 }} htmlFor="spot-actual">What did it cost in the end? (optional)</label>
        <input id="spot-actual" style={{ ...fieldSty, maxWidth: 220 }} type="number" min="0" placeholder="0" value={actual}
          onChange={e => setActual(e.target.value)} onBlur={commit} />

        <div style={{ ...smallLabel, marginTop: 14 }}>How was it?</div>
        <div role="group" aria-label="Your rating" style={{ display: 'flex', gap: 4 }}>
          {[1, 2, 3, 4, 5].map(n => (
            <button key={n} type="button" aria-label={`Rate ${n} of 5`} aria-pressed={mine === n}
              onClick={() => onPatch({ [`ratings.${uid}`]: n }, { ratings: { ...(trip.ratings || {}), [uid]: n } })}
              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 24, padding: 2, color: mine >= n ? 'var(--terracotta)' : 'var(--rule)' }}>★</button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontFamily: 'var(--pen)', fontSize: 14 }}>
          Would we go back?
          {[['Yes', true], ['No', false]].map(([label, v]) => (
            <button key={label} type="button" aria-pressed={goBack === v}
              onClick={() => onPatch({ [`goBack.${uid}`]: v }, { goBack: { ...(trip.goBack || {}), [uid]: v } })}
              style={{ ...outlineBtn, minHeight: 30, background: goBack === v ? 'var(--navy)' : 'transparent', color: goBack === v ? 'var(--paper)' : 'var(--ink)' }}>{label}</button>
          ))}
        </div>

        {est && act ? (
          <div data-testid="actual-vs-estimate" style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-soft)', marginTop: 14 }}>
            {fmtCost(est)} est. → {fmtCost(act)} actual ({pctDiff(est, act)})
          </div>
        ) : null}
        <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          {canPickNext && (
            <button type="button" onClick={() => { commit(); onPickNext(); }} style={{ ...primaryBtn(true), marginTop: 0, flex: '1 1 180px', width: 'auto' }}>Pick our next adventure</button>
          )}
          <button type="button" onClick={() => { commit(); onDismiss(); }} style={{ flex: '1 1 100px', padding: 12, borderRadius: 0, background: 'transparent', border: '1px solid var(--rule)', color: 'var(--ink)', fontFamily: 'var(--pen)', fontSize: 14, cursor: 'pointer' }}>Close</button>
        </div>
      </div>
    </section>
  );
}

// ─── With no spotlight: 'Where to next?' (EXPL-SPOT-011) ───────────────────

function SpotlightInvite({ suggestion, onPick, onSuggest }) {
  const n = suggestion && suggestion.startDate ? T.daysBetween(T.today(), suggestion.startDate) : null;
  return (
    <section data-testid="spotlight-invite" style={{
      margin: '14px 16px 4px', padding: '14px 16px', border: '1px dashed var(--ink-soft)',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
    }}>
      <div>
        <div style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 17, color: 'var(--ink)' }}>Where to next?</div>
        <div style={{ fontFamily: 'var(--pen)', fontSize: 13, color: 'var(--ink-soft)', marginTop: 2 }}>Pick one trip for the whole family to count down to.</div>
        {suggestion && (
          <button type="button" data-testid="spotlight-suggestion" onClick={() => onSuggest(suggestion)} aria-label={`Make ${suggestion.name} our next adventure`}
            style={{ ...quietBtn, color: 'var(--terracotta)', fontSize: 14, marginTop: 4, padding: 0 }}>
            ✈ {suggestion.name}{n !== null && n > 0 ? ` in ${daysLabel(n)}` : ''}? Make it our next adventure
          </button>
        )}
      </div>
      <button type="button" onClick={onPick} style={{ padding: '8px 16px', border: '1px solid var(--navy)', borderRadius: 0, background: 'var(--navy)', color: 'var(--paper)', fontFamily: 'var(--pen)', fontSize: 14, cursor: 'pointer' }}>Pick our next adventure</button>
    </section>
  );
}

function SpotlightPicker({ trips, onPick, onClose }) {
  return (
    <div className="modal-backdrop" style={{ position: 'fixed', inset: 0, zIndex: 210, background: 'oklch(21% 0.045 262 / 0.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div role="dialog" aria-label="Pick our next adventure" style={{ background: 'var(--paper)', borderTop: '5px solid var(--navy)', padding: '20px 18px 30px', width: '100%', maxWidth: 500, maxHeight: '80vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <span style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 20, color: 'var(--ink)' }}>Pick our next adventure</span>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 18, cursor: 'pointer', color: 'var(--ink-fade)', lineHeight: 1, padding: 4 }}>✕</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[...trips].sort(compareTrips).map(t => (
            <button type="button" key={t.id} onClick={() => onPick(t)} style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, textAlign: 'left',
              padding: '12px', borderRadius: 0, cursor: 'pointer', background: 'var(--card)', border: '1px solid var(--rule-soft)',
            }}>
              <span style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 16, color: 'var(--ink)' }}>{t.name}</span>
              <StatusBadge status={stageOf(t)} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Our travel story (EXPL-MEM-001) ──────────────────────────────────────

function storyYear(t) {
  const d = t.startDate || t.targetDate;
  return d ? d.slice(0, 4) : 'Undated';
}
function firstMoment(t) {
  const ms = [...(t.moments || [])].sort((a, b) => (a.at || 0) - (b.at || 0));
  return ms[0] || null;
}

function TravelStory({ trips, onOpen }) {
  if (!trips.length) return null;
  const years = {};
  trips.forEach(t => { (years[storyYear(t)] = years[storyYear(t)] || []).push(t); });
  const order = Object.keys(years).sort((a, b) => (a === 'Undated' ? 1 : b === 'Undated' ? -1 : b.localeCompare(a)));
  return (
    <section data-testid="travel-story" aria-label="Our travel story" style={{ padding: '8px 16px 16px' }}>
      <div style={{ fontFamily: 'var(--hand)', fontWeight: 800, fontSize: 20, color: 'var(--ink)', margin: '8px 0 4px' }}>Our travel story</div>
      {order.map(y => {
        const list = [...years[y]].sort((a, b) => ((b.startDate || '') > (a.startDate || '') ? 1 : -1));
        const days = list.reduce((sum, t) => sum + T.tripLength(t), 0);
        return (
          <div key={y} data-testid="story-year" data-year={y} style={{ marginTop: 12 }}>
            <div data-testid="story-year-heading" style={{ fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '0.08em', color: 'var(--ink-fade)', marginBottom: 6 }}>
              {y} · {list.length} {list.length === 1 ? 'trip' : 'trips'} · {daysLabel(days)} away
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {list.map(t => {
                const avg = avgRating(t), m = firstMoment(t);
                return (
                  <button type="button" key={t.id} data-testid="story-entry" onClick={() => onOpen(t)} style={{
                    textAlign: 'left', padding: '12px 14px', borderRadius: 0, cursor: 'pointer',
                    background: 'var(--card)', border: '1px solid var(--rule-soft)', borderLeft: '4px solid var(--olive)',
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 17, color: 'var(--ink)' }}>{t.name}</span>
                      {avg !== null && <span data-testid="story-rating" style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--terracotta)' }}>★ {avg}</span>}
                    </div>
                    <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)', marginTop: 4 }}>
                      {t.startDate ? `${dateRange(t)} · ` : ''}{daysLabel(T.tripLength(t))} away
                    </div>
                    {m && <div style={{ fontFamily: 'var(--pen)', fontSize: 13, color: 'var(--ink-fade)', marginTop: 4 }}>“{m.text}”</div>}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
}

// ─── A year ago today (EXPL-MEM-002) ──────────────────────────────────────

function otdDismissed(tripId) {
  try { return localStorage.getItem(OTD_KEY) === `${T.today()}:${tripId}`; } catch { return false; }
}
function OnThisDay({ memory, onOpen, onDismiss }) {
  return (
    <section data-testid="on-this-day" style={{ margin: '14px 16px 4px', padding: '12px 14px', background: 'color-mix(in oklch, var(--olive) 10%, var(--card))', border: '1px solid var(--olive)', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
      <button type="button" onClick={onOpen} style={{ flex: 1, textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
        <div style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 16, color: 'var(--ink)' }}>
          {T.yearsAgoLabel(memory.years)}: {memory.trip.name}
        </div>
        {memory.moment && <div style={{ fontFamily: 'var(--pen)', fontSize: 13, color: 'var(--ink-soft)', marginTop: 2 }}>“{memory.moment.text}”</div>}
      </button>
      <button type="button" aria-label="Dismiss for today" onClick={onDismiss} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-fade)', fontSize: 16, padding: 2 }}>✕</button>
    </section>
  );
}

// ─── Trip sheet: live sections (saved as you go) ──────────────────────────

function SheetSpotlight({ trip, spotlight, onMake, onUnspot }) {
  const [confirming, setConfirming] = React.useState(false);
  if (!trip.id || stageOf(trip) === 'done') return null;
  const isSpot = spotlight && spotlight.id === trip.id;
  return (
    <div data-testid="sheet-spotlight" style={{ marginBottom: 18, padding: '12px 14px', border: '1px solid var(--rule-soft)', background: isSpot ? 'color-mix(in oklch, var(--accent) 8%, transparent)' : 'var(--card)' }}>
      {isSpot ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontFamily: 'var(--sans)', fontWeight: 800, fontSize: 13, color: 'var(--terracotta)' }}>✈ Our next adventure</span>
          <button type="button" onClick={onUnspot} style={quietBtn}>Take out of spotlight</button>
        </div>
      ) : confirming ? (
        <div data-testid="confirm-replace">
          <div style={{ fontFamily: 'var(--pen)', fontSize: 14, color: 'var(--ink)', marginBottom: 8 }}>
            ‘{trip.name}’ will replace ‘{spotlight.name}’ as our next adventure. {spotlight.name} keeps everything it has.
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={onMake} style={{ ...outlineBtn, flex: 1, background: 'var(--navy)', color: 'var(--paper)', borderColor: 'var(--navy)' }}>Yes, replace it</button>
            <button type="button" onClick={() => setConfirming(false)} style={{ ...outlineBtn, flex: 1 }}>Keep {spotlight.name}</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => (spotlight ? setConfirming(true) : onMake())} style={{ ...outlineBtn, width: '100%', borderColor: 'var(--terracotta)', color: 'var(--terracotta)' }}>
          ✈ Make this our next adventure
        </button>
      )}
    </div>
  );
}

function SheetLive({ trip, meta, by, onPatch, onSaveUsual }) {
  const [editUsual, setEditUsual] = React.useState(false);
  if (!trip.id) return null;
  const stage = stageOf(trip);
  const prep = trip.prep || [];
  return (
    <div data-testid="sheet-live" style={{ marginBottom: 18 }}>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-fade)', marginBottom: 8 }}>These sections save as you go.</div>
      {stage !== 'done' && (
        <div style={sectionSty}>
          <div style={sectionTitle}>Bookings</div>
          <BookingsEditor trip={trip} onChange={bs => onPatch({ bookings: bs })} />
        </div>
      )}
      <div style={sectionSty}>
        <div style={sectionTitle}>Prep checklist {prep.length ? <span data-testid="sheet-prep-count" style={{ fontFamily: 'var(--mono)', fontSize: 11, fontWeight: 400, color: 'var(--ink-soft)' }}>· {prepCount(prep)}</span> : null}</div>
        <PrepList items={prep} onChange={items => onPatch({ prep: items })} testid="sheet-prep" />
        <button type="button" onClick={() => setEditUsual(v => !v)} aria-expanded={editUsual} style={{ ...quietBtn, marginTop: 8 }}>
          {editUsual ? 'Done editing our usual list' : 'Edit our usual list'}
        </button>
        {editUsual && (
          <div style={{ marginTop: 8, padding: 10, background: 'var(--paper-2)' }}>
            <div style={smallLabel}>Our usual list</div>
            <PrepList items={usualPrepItems(meta)} onChange={onSaveUsual} testid="usual-prep" />
          </div>
        )}
      </div>
      {stage !== 'done' && (
        <div style={sectionSty}>
          <div style={sectionTitle}>Trip fund</div>
          <TripFund trip={trip} by={by} onChange={onPatch} />
        </div>
      )}
      {(trip.moments || []).length > 0 && (
        <div style={sectionSty}>
          <div style={sectionTitle}>Moments</div>
          <MomentsList moments={trip.moments} testid="sheet-moments" />
        </div>
      )}
      {stage === 'done' && (parseCost(trip.actualCost) || avgRating(trip) !== null) && (
        <div style={sectionSty} data-testid="sheet-recap">
          {parseCost(trip.estimatedCost) && parseCost(trip.actualCost) && (
            <div style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-soft)' }}>
              {fmtCost(trip.estimatedCost)} est. → {fmtCost(trip.actualCost)} actual ({pctDiff(parseCost(trip.estimatedCost), parseCost(trip.actualCost))})
            </div>
          )}
          {avgRating(trip) !== null && <div style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--terracotta)', marginTop: 4 }}>★ {avgRating(trip)} average</div>}
        </div>
      )}
      {(trip.stageHistory || []).length > 0 && (
        <div style={sectionSty}>
          <div style={smallLabel}>Stage history</div>
          <ul data-testid="stage-history" style={{ listStyle: 'none', margin: 0, padding: 0, fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)' }}>
            {trip.stageHistory.map((c, i) => <li key={i} style={{ padding: '2px 0' }}>{stageChangeLine(c)}</li>)}
          </ul>
        </div>
      )}
      {(trip.spotlightHistory || []).length > 0 && (
        <div style={sectionSty}>
          <div style={smallLabel}>Spotlight history</div>
          <ul data-testid="spotlight-history" style={{ listStyle: 'none', margin: 0, padding: 0, fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)' }}>
            {trip.spotlightHistory.map((p, i) => <li key={i} style={{ padding: '2px 0' }}>{spotlightPeriodLine(p)}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

// ─── App root ─────────────────────────────────────────────────────────────

function ExploringApp() {
  const { household, user } = useExAuth();
  const householdId = household?.id;
  const uid = user && user.uid;
  const by = whoName(user);
  const memberUids = (household && household.memberUids) || [];

  // Seed from localStorage while Firebase loads; replaced by onSnapshot
  const [trips,   setTrips]   = React.useState(() => loadTripsLocal());
  const [meta,    setMeta]    = React.useState(() => loadExploringMetaLocal());
  const [loaded,  setLoaded]  = React.useState(false);
  const [tab,     setTab]     = React.useState('trips');
  const [sheet,   setSheet]   = React.useState(null); // null | {} (new) | trip (edit)
  const [picking, setPicking] = React.useState(false);
  const [otdHidden, setOtdHidden] = React.useState(false);
  const synced = React.useRef(new Set());

  // Real-time Firestore subscriptions
  React.useEffect(() => {
    if (!householdId) return;
    const u1 = subscribeTrips(householdId, ts => { setTrips(ts); setLoaded(true); });
    const u2 = subscribeExploringMeta(householdId, setMeta);
    return () => { u1 && u1(); u2 && u2(); };
  }, [householdId]);

  const spotlight = T.spotlightOf(trips, meta);
  const finished  = T.finishedOf(trips, meta);
  const openTrips = trips.filter(t => stageOf(t) !== 'done');

  function applyLocal(patches, metaPatch) {
    setTrips(prev => {
      const next = prev.map(t => patches[t.id] ? { ...t, ...patches[t.id] } : t);
      saveTripsLocal(next);
      return next;
    });
    if (metaPatch && Object.keys(metaPatch).length) {
      setMeta(m => { const n = { ...m, ...metaPatch }; saveExploringMetaLocal(n); return n; });
    }
  }
  // `remote` may use dotted paths or FieldValues; `local` is what the screen shows.
  function patchTrip(id, remote, local) {
    applyLocal({ [id]: local || remote });
    updateTrip(householdId, id, remote).catch(console.error);
  }
  // Spotlight pointer + the trips it touches, applied at once, written as one batch.
  function applySpotlight(patches, metaPatch) {
    applyLocal(patches, metaPatch);
    saveSpotlightChange(householdId, patches, metaPatch).catch(console.error);
  }

  // Calendar stages (EXPL-SPOT-003): move Booked-or-later trips to the stage
  // their dates say, once the household's trips have loaded.
  React.useEffect(() => {
    if (!loaded || !householdId) return;
    const patches = {};
    let metaPatch = {};
    trips.forEach(t => {
      if (!['booked', 'prepping', 'away'].includes(t.status)) return;
      const to = T.calendarStage(t);
      if (to === t.status || synced.current.has(`${t.id}:${to}`)) return;
      synced.current.add(`${t.id}:${to}`);
      const p = { status: to, stageHistory: withStageChange(t.stageHistory, t.status, to, 'auto') };
      if (to === 'done' && meta.spotlightTripId === t.id) {
        p.spotlightHistory = closeSpotlightPeriod(t, { endReason: 'completed', stageAtEnd: 'done' });
        metaPatch = { spotlightTripId: null, finishedTripId: t.id };
      }
      patches[t.id] = p;
    });
    if (Object.keys(patches).length) applySpotlight(patches, metaPatch);
  }, [loaded, householdId, trips, meta.spotlightTripId]);

  function makeSpotlight(next) {
    const patches = {};
    if (spotlight && spotlight.id !== next.id) {
      patches[spotlight.id] = { spotlightHistory: closeSpotlightPeriod(spotlight, { endReason: 'replaced', replacedBy: next.name }) };
    }
    if (!(spotlight && spotlight.id === next.id)) patches[next.id] = { spotlightHistory: startSpotlightPeriod(next, by) };
    applySpotlight(patches, { spotlightTripId: next.id, finishedTripId: null });
    setSheet(null); setPicking(false);
  }
  function unspot() {
    if (!spotlight) return;
    applySpotlight({ [spotlight.id]: { spotlightHistory: closeSpotlightPeriod(spotlight, { endReason: 'removed' }) } }, { spotlightTripId: null });
    setSheet(null);
  }

  // Works out the status a save or a card button should leave a trip in, with
  // the history entries for it (EXPL-SPOT-003/005).
  function stagePatch(trip, chosen, fields) {
    const before = trip.status || 'dreaming';
    let to = chosen;
    const merged = { ...trip, ...fields, status: chosen };
    if (['booked', 'prepping', 'away'].includes(chosen)) {
      to = merged.startDate ? T.calendarStage({ ...merged, status: 'booked' }) : 'booked';
    }
    if (to === before) return { status: to };
    let history = trip.stageHistory || [];
    if (chosen !== before) {
      history = withStageChange(history, before, chosen, by);
      if (to !== chosen) history = withStageChange(history, chosen, to, 'auto');
    } else {
      history = withStageChange(history, before, to, 'auto');
    }
    return { status: to, stageHistory: history };
  }
  function finishOrPatch(trip, changes) {
    if (changes.status === 'done' && spotlight && spotlight.id === trip.id) {
      applySpotlight({
        [trip.id]: { ...changes, spotlightHistory: closeSpotlightPeriod(trip, { endReason: 'completed', stageAtEnd: 'done' }) },
      }, { spotlightTripId: null, finishedTripId: trip.id });
    } else {
      patchTrip(trip.id, changes);
    }
  }

  function advance(trip) {
    const stage = stageOf(trip);
    const chosen = stage === 'dreaming' ? 'planning' : stage === 'planning' ? 'booked' : null;
    if (!chosen) return;
    patchTrip(trip.id, stagePatch(trip, chosen, {}));
  }

  async function handleSave(data) {
    if (data.id) {
      const existing = trips.find(t => t.id === data.id) || data;
      const { id, ...fields } = data;
      const changes = { ...fields, ...stagePatch(existing, fields.status, fields) };
      if (!changes.stageHistory) delete changes.stageHistory;
      finishOrPatch(existing, changes);
    } else {
      const status = ['booked'].includes(data.status) && data.startDate ? T.calendarStage({ ...data, status: 'booked' }) : data.status;
      addTrip(householdId, { ...data, status }).catch(err => console.error('add trip failed:', err));
    }
    setSheet(null);
  }

  async function handleDelete(id) {
    setTrips(prev => prev.filter(t => t.id !== id));
    deleteTrip(householdId, id).catch(err => console.error('delete trip failed:', err));
    if (meta.spotlightTripId === id || meta.finishedTripId === id) {
      const cleared = {
        spotlightTripId: meta.spotlightTripId === id ? null : meta.spotlightTripId,
        finishedTripId:  meta.finishedTripId  === id ? null : meta.finishedTripId,
      };
      applyLocal({}, cleared);
      saveSpotlightChange(householdId, {}, cleared).catch(console.error);
    }
    setSheet(null);
  }

  function heart(trip, on) {
    const hs = heartsOf(trip);
    const local = { hearts: on ? [...hs.filter(h => h !== uid), uid] : hs.filter(h => h !== uid) };
    const fv = firebase.firestore.FieldValue;
    patchTrip(trip.id, { hearts: on ? fv.arrayUnion(uid) : fv.arrayRemove(uid) }, local);
  }
  function saveUsual(items) {
    const usualPrep = items.map(i => ({ id: i.id && !String(i.id).startsWith('starter-') ? i.id : generateId(), text: i.text, done: false }));
    applyLocal({}, { usualPrep });
    saveSpotlightChange(householdId, {}, { usualPrep }).catch(console.error);
  }
  function dismissFinished() {
    const id = finished && finished.id;
    const p = {};
    // A trip that reached Home again before anyone opened Exploring still has
    // an open period; close it as completed.
    if (finished && openSpotlightPeriod(finished)) p[id] = { spotlightHistory: closeSpotlightPeriod(finished, { endReason: 'completed', stageAtEnd: 'done' }) };
    applySpotlight(p, { finishedTripId: null, spotlightTripId: meta.spotlightTripId === id ? null : meta.spotlightTripId });
  }

  const memory = !otdHidden ? T.onThisDay(trips) : null;
  const showMemory = memory && !otdDismissed(memory.trip.id);
  function dismissMemory() {
    try { localStorage.setItem(OTD_KEY, `${T.today()}:${memory.trip.id}`); } catch {}
    setOtdHidden(true);
  }

  const listTrips = openTrips.filter(t => !spotlight || t.id !== spotlight.id);
  const storyTrips = trips.filter(t => stageOf(t) === 'done' && (!finished || t.id !== finished.id));
  const suggestion = [...openTrips]
    .filter(t => ['booked', 'prepping', 'away'].includes(stageOf(t)) && t.startDate)
    .sort((a, b) => (a.startDate < b.startDate ? -1 : 1))[0] || null;

  // Keep the open sheet in step with live data.
  const sheetTrip = sheet && sheet.id ? (trips.find(t => t.id === sheet.id) || sheet) : sheet;

  return (
    <div style={{ maxWidth: 860, margin: '0 auto', background: 'var(--paper)', minHeight: '100vh' }}>
      <Nav tab={tab} setTab={setTab} onAdd={() => setSheet({})} />
      <TabBar tab={tab} setTab={setTab} />

      <div style={{ paddingBottom: 40 }}>
        {tab === 'trips' && (
          <>
            {showMemory && <OnThisDay memory={memory} onOpen={() => setSheet(memory.trip)} onDismiss={dismissMemory} />}
            {spotlight && (
              <SpotlightCard
                key={spotlight.id}
                trip={spotlight}
                by={by}
                meta={meta}
                onOpen={() => setSheet(spotlight)}
                onPatch={(remote, local) => patchTrip(spotlight.id, remote, local)}
                onAdvance={() => advance(spotlight)}
              />
            )}
            {finished && (
              <WelcomeHomeCard
                key={finished.id}
                trip={finished}
                uid={uid}
                canPickNext={openTrips.length > 0}
                onPatch={(remote, local) => patchTrip(finished.id, remote, local)}
                onPickNext={() => setPicking(true)}
                onDismiss={dismissFinished}
              />
            )}
            {!spotlight && !finished && openTrips.length > 0 && (
              <SpotlightInvite suggestion={suggestion} onPick={() => setPicking(true)} onSuggest={makeSpotlight} />
            )}
            <TripList trips={listTrips} hasAny={trips.length > 0} onEdit={t => setSheet(t)} onAdd={() => setSheet({})}
              uid={uid} memberUids={memberUids} onHeart={heart} />
            <TravelStory trips={storyTrips} onOpen={t => setSheet(t)} />
          </>
        )}
        {tab === 'calendar' && <CalendarView trips={trips} />}
      </div>

      {sheet !== null && (
        <TripSheet
          key={sheet.id || 'new'}
          trip={sheetTrip}
          top={<SheetSpotlight trip={sheetTrip} spotlight={spotlight} onMake={() => makeSpotlight(sheetTrip)} onUnspot={unspot} />}
          onSave={handleSave}
          onDelete={handleDelete}
          onClose={() => setSheet(null)}
        >
          <SheetLive trip={sheetTrip} meta={meta} by={by} onPatch={(remote, local) => patchTrip(sheetTrip.id, remote, local)} onSaveUsual={saveUsual} />
        </TripSheet>
      )}
      {picking && (
        <SpotlightPicker trips={openTrips} onPick={makeSpotlight} onClose={() => setPicking(false)} />
      )}
    </div>
  );
}

function ExploringRoot() {
  return (
    <ExAuthProvider>
      <ExploringApp />
    </ExAuthProvider>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<ExploringRoot />);
