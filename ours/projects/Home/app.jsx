// app.jsx — Our Home

// ─── Auth import ──────────────────────────────────────────────────────────
const { AuthProvider: HomeAuthProvider, useAuth: useHomeAuth } = window._oursAuth;

// ─── Constants ────────────────────────────────────────────────────────────

const STATUSES = [
  { id: 'dreaming',     label: 'Dreaming',    color: 'var(--ink-fade)', bg: 'transparent',            border: 'var(--rule)' },
  { id: 'planning',     label: 'Planning',    color: 'var(--ink)',      bg: 'color-mix(in oklch, var(--accent) 12%, transparent)',  border: 'var(--olive)' },
  { id: 'quoted',       label: 'Quoted',      color: 'var(--ink)',      bg: 'color-mix(in oklch, var(--accent) 12%, transparent)', border: 'var(--clay)' },
  { id: 'in-progress',  label: 'In Progress', color: '#fdf6ec',         bg: 'var(--terracotta)',       border: '#5a3a20' },
  { id: 'done',         label: 'Done',        color: 'var(--ink-fade)', bg: 'color-mix(in oklch, var(--navy) 10%, transparent)',  border: 'var(--olive)' },
];

const CATEGORIES = [
  { id: 'kitchen',  label: 'Kitchen',     emoji: '🍳' },
  { id: 'bathroom', label: 'Bathroom',    emoji: '🚿' },
  { id: 'outdoor',  label: 'Outdoor',     emoji: '🌿' },
  { id: 'bedroom',  label: 'Bedroom',     emoji: '🛏' },
  { id: 'living',   label: 'Living Room', emoji: '🛋' },
  { id: 'basement', label: 'Basement',    emoji: '🔧' },
  { id: 'garage',   label: 'Garage',      emoji: '🏠' },
  { id: 'other',    label: 'Other',       emoji: '📋' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────

function fmtCost(n) {
  if (!n && n !== 0) return '';
  const num = Number(String(n).replace(/[^0-9.]/g, ''));
  if (isNaN(num)) return '';
  return '$' + num.toLocaleString();
}

function parseCost(raw) {
  if (!raw && raw !== 0) return null;
  const n = Number(String(raw).replace(/[^0-9.]/g, ''));
  return isNaN(n) || n === 0 ? null : n;
}

function statusInfo(id) {
  return STATUSES.find(s => s.id === id) || STATUSES[0];
}

function categoryInfo(id) {
  return CATEGORIES.find(c => c.id === id) || null;
}

// ─── Lifecycle, quotes and focus helpers ──────────────────────────────────

const STAGES = ['dreaming', 'planning', 'quoted', 'in-progress', 'done'];
const ADVANCE_LABEL = {
  dreaming: 'Move to Planning', planning: 'Mark as Quoted',
  quoted: 'Start the work', 'in-progress': 'Mark it done',
};
const ARRANGE_KEY = 'hm_arrange';
const ARRANGEMENTS = [
  { id: 'status', label: 'Status' },
  { id: 'room',   label: 'Room' },
  { id: 'cost',   label: 'Cost' },
];

function nextStage(status) {
  const i = STAGES.indexOf(status || 'dreaming');
  return i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1] : null;
}

// A project's quotes. Projects saved before quotes existed carry only a typed
// quotedCost — show that as a single chosen quote with no source.
function projectQuotes(project) {
  if (Array.isArray(project.quotes)) return project.quotes;
  const legacy = parseCost(project.quotedCost);
  return legacy ? [{ id: 'legacy', from: '', amount: legacy, date: '', note: '', chosen: true }] : [];
}
function chosenAmount(quotes) {
  const chosen = (quotes || []).find(q => q.chosen);
  return chosen ? parseCost(chosen.amount) : null;
}

function pctDiff(from, to) {
  const diff = to - from;
  return `${diff > 0 ? '+' : '-'}${Math.round(Math.abs(diff) / from * 100)}%`;
}
// One-line cost summary used where CostDisplay's colours don't fit.
function costLine(project) {
  const est = parseCost(project.estimatedCost), quo = parseCost(project.quotedCost);
  if (est && quo) return `${fmtCost(est)} → ${fmtCost(quo)} (${pctDiff(est, quo)})`;
  if (est) return `est. ${fmtCost(est)}`;
  if (quo) return `quoted ${fmtCost(quo)}`;
  return '';
}

const DATE_FMT = { month: 'short', day: 'numeric', year: 'numeric' };
function fmtDateMs(ms) { return new Date(ms).toLocaleDateString('en-US', DATE_FMT); }
function fmtDateStr(s) {            // 'YYYY-MM-DD' as a local date, never UTC
  if (!s) return '';
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', DATE_FMT);
}
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function daysBetween(fromMs, toMs) { return Math.max(0, Math.floor((toMs - fromMs) / 86400000)); }
function daysLabel(n) { return `${n} day${n === 1 ? '' : 's'}`; }
function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
function whoName(user) { return ((user && user.displayName) || 'Someone').split(' ')[0]; }

// Every status change is appended here: { from, to, at, by }.
function withStageChange(project, to, by) {
  return [...(project.stageHistory || []), { from: project.status || 'dreaming', to, at: Date.now(), by }];
}
// Focus periods: { startedAt, startedBy, stageAtStart, endedAt, endReason, stageAtEnd, replacedBy }.
function openFocusPeriod(project) {
  const h = project.focusHistory || [];
  const last = h[h.length - 1];
  return last && !last.endedAt ? last : null;
}
function closeFocusPeriod(project, patch) {
  const h = [...(project.focusHistory || [])];
  const i = h.length - 1;
  if (i >= 0 && !h[i].endedAt) h[i] = { ...h[i], endedAt: Date.now(), stageAtEnd: project.status || 'dreaming', ...patch };
  return h;
}
function startFocusPeriod(project, by) {
  return [...(project.focusHistory || []), { startedAt: Date.now(), startedBy: by, stageAtStart: project.status || 'dreaming' }];
}
const FOCUS_END_LABEL = { removed: 'Taken out of focus', completed: 'Completed' };
function focusPeriodLine(p) {
  const stages = `${statusInfo(p.stageAtStart).label} → ${statusInfo(p.stageAtEnd || p.stageAtStart).label}`;
  if (!p.endedAt) return `Since ${fmtDateMs(p.startedAt)} · started at ${statusInfo(p.stageAtStart).label} · In focus now`;
  const how = p.endReason === 'replaced' ? `Replaced by ${p.replacedBy || 'another project'}` : (FOCUS_END_LABEL[p.endReason] || 'Ended');
  return `${fmtDateMs(p.startedAt)} – ${fmtDateMs(p.endedAt)} · ${stages} · ${how}`;
}
function stageChangeLine(c) {
  return `${statusInfo(c.from).label} → ${statusInfo(c.to).label} · ${fmtDateMs(c.at)} · ${c.by || 'Someone'}`;
}


// ─── Nav ──────────────────────────────────────────────────────────────────

function Nav({ onAdd }) {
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
        background: 'var(--olive)', border: '1px solid #3e4823',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: '#f7f5e6', fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 14,
        flexShrink: 0,
      }}>H</div>

      <span style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 17, color: 'var(--ink)', flex: 1 }}>
        Our Home
      </span>

      <button
        onClick={onAdd}
        style={{
          padding: '5px 14px',
          border: '1px solid var(--olive)',
          borderRadius: 0,
          background: 'var(--olive)', color: '#f7f5e6',
          fontFamily: 'var(--pen)', fontSize: 13,
          cursor: 'pointer',
        }}
      >＋ Project</button>
    </nav>
  );
}

// ─── Status badge ──────────────────────────────────────────────────────────

function StatusBadge({ status }) {
  const s = statusInfo(status);
  return (
    <span style={{
      fontFamily: 'var(--mono)', fontSize: 10,
      letterSpacing: '0.07em', textTransform: 'uppercase',
      padding: '2px 8px', borderRadius: 0,
      background: s.bg, border: `1px solid ${s.border}`,
      color: s.color, whiteSpace: 'nowrap',
    }}>{s.label}</span>
  );
}

// ─── Cost comparison display ───────────────────────────────────────────────

function CostDisplay({ estimated, quoted, actual }) {
  const est = parseCost(estimated);
  const quo = parseCost(quoted);
  const act = parseCost(actual);

  if (act) {
    return (
      <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)' }}>
        {est ? `${fmtCost(est)} est. → ${fmtCost(act)} actual (${pctDiff(est, act)})` : `${fmtCost(act)} actual`}
      </span>
    );
  }

  if (!est && !quo) return null;

  if (est && !quo) {
    return (
      <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)' }}>
        💰 est. {fmtCost(est)}
      </span>
    );
  }

  if (!est && quo) {
    return (
      <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)' }}>
        📋 quoted {fmtCost(quo)}
      </span>
    );
  }

  // Both — show comparison
  const diff = quo - est;
  const pct  = Math.round(Math.abs(diff) / est * 100);
  const over = diff > 0;
  return (
    <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)' }}>
      💰 {fmtCost(est)}
      <span style={{ color: 'var(--ink-fade)', margin: '0 4px' }}>→</span>
      <span style={{ color: over ? 'var(--terracotta)' : 'var(--olive)' }}>
        {fmtCost(quo)}
      </span>
      <span style={{ opacity: 0.6, marginLeft: 4 }}>({over ? '+' : '-'}{pct}%)</span>
    </span>
  );
}

// ─── Project card ──────────────────────────────────────────────────────────

function ProjectCard({ project, onClick }) {
  const cat  = categoryInfo(project.category);
  const s    = statusInfo(project.status);
  const inProgress = project.status === 'in-progress';

  return (
    <div
      onClick={onClick}
      style={{
        border: '1px solid var(--rule-soft)',
        borderLeft: `4px solid ${inProgress ? 'var(--terracotta)' : s.id === 'done' ? 'var(--olive)' : 'var(--rule-soft)'}`,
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
          {cat && <span style={{ fontSize: 18, flexShrink: 0 }}>{cat.emoji}</span>}
          <span style={{
            fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 18,
            color: s.id === 'done' ? 'var(--ink-fade)' : 'var(--ink)',
            lineHeight: 1.1,
            textDecoration: s.id === 'done' ? 'line-through' : 'none',
            opacity: s.id === 'done' ? 0.55 : 1,
          }}>{project.name}</span>
        </div>
        <StatusBadge status={project.status} />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8, alignItems: 'center' }}>
        {cat && (
          <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-fade)' }}>
            {cat.label}
          </span>
        )}
        <CostDisplay estimated={project.estimatedCost} quoted={project.quotedCost} actual={project.status === 'done' ? project.actualCost : null} />
      </div>

      {project.notes && (
        <div style={{
          fontFamily: 'var(--pen)', fontSize: 12, color: 'var(--ink-fade)',
          marginTop: 6, lineHeight: 1.4,
          // Clamp to 2 lines
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
        }}>
          {project.notes}
        </div>
      )}
    </div>
  );
}

// ─── Project list ──────────────────────────────────────────────────────────

const STATUS_ORDER = { 'in-progress': 0, quoted: 1, planning: 2, dreaming: 3, done: 4 };
function byStatus(a, b) { return (STATUS_ORDER[a.status] ?? 3) - (STATUS_ORDER[b.status] ?? 3); }
function costOf(p) { return parseCost(p.quotedCost) ?? parseCost(p.estimatedCost); }

const listHeading = {
  fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '0.12em',
  textTransform: 'uppercase', color: 'var(--ink-fade)', marginTop: 10,
};

function ArrangeBy({ arrange, onArrange }) {
  return (
    <div role="group" aria-label="Arrange by" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-fade)', marginRight: 2 }}>Arrange by</span>
      {ARRANGEMENTS.map(a => (
        <button
          key={a.id}
          aria-pressed={arrange === a.id}
          onClick={() => onArrange(a.id)}
          style={{
            padding: '5px 12px', borderRadius: 0, cursor: 'pointer',
            border: `1px solid ${arrange === a.id ? 'var(--navy)' : 'var(--rule)'}`,
            background: arrange === a.id ? 'var(--navy)' : 'var(--card)',
            color: arrange === a.id ? 'var(--paper)' : 'var(--ink-soft)',
            fontFamily: 'var(--pen)', fontSize: 13,
          }}
        >{a.label}</button>
      ))}
    </div>
  );
}

// `projects` excludes the focus project (it is pinned above); `hasAny` says
// whether the household has any project at all, focus included.
function ProjectList({ projects, hasAny, arrange, onArrange, onEdit, onAdd }) {
  const [showDone, setShowDone] = React.useState(false); // collapsed on every visit

  if (!hasAny) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 24px', color: 'var(--ink-soft)' }}>
        <div style={{ fontSize: 40, marginBottom: 16 }}>🏠</div>
        <div style={{ fontFamily: 'var(--hand)', fontSize: 22, marginBottom: 8 }}>
          What needs to happen around the house?
        </div>
        <div style={{ fontFamily: 'var(--pen)', fontSize: 14, marginBottom: 24, color: 'var(--ink-fade)', lineHeight: 1.5 }}>
          Track projects from a quick fix to a full renovation —<br />
          estimate the cost, log the quote, mark it done.
        </div>
        <button
          onClick={onAdd}
          style={{
            padding: '10px 22px',
            border: '1px solid var(--olive)',
            borderRadius: 0,
            background: 'var(--olive)', color: '#f7f5e6',
            fontFamily: 'var(--pen)', fontSize: 14,
            cursor: 'pointer',
          }}
        >＋ Add a project</button>
      </div>
    );
  }

  const open = projects.filter(p => p.status !== 'done');
  const done = projects.filter(p => p.status === 'done');
  const card = p => <ProjectCard key={p.id} project={p} onClick={() => onEdit(p)} />;

  let body;
  if (arrange === 'room') {
    const groups = [...CATEGORIES.map(c => ({ id: c.id, label: c.label })), { id: '', label: 'No room' }]
      .map(g => ({ ...g, items: open.filter(p => (categoryInfo(p.category) ? p.category : '') === g.id).sort(byStatus) }))
      .filter(g => g.items.length);
    body = groups.map(g => (
      <React.Fragment key={g.id || 'none'}>
        <div style={listHeading} data-testid="room-heading">{g.label}</div>
        {g.items.map(card)}
      </React.Fragment>
    ));
  } else if (arrange === 'cost') {
    body = [...open].sort((a, b) => (costOf(b) ?? -1) - (costOf(a) ?? -1)).map(card);
  } else {
    body = [...open].sort(byStatus).map(card);
  }

  return (
    <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      {open.length >= 2 && <ArrangeBy arrange={arrange} onArrange={onArrange} />}
      {body}

      {done.length > 0 && (
        <>
          <button
            aria-expanded={showDone}
            onClick={() => setShowDone(s => !s)}
            style={{
              ...listHeading, display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              width: '100%', padding: '10px 12px', cursor: 'pointer', borderRadius: 0,
              background: 'var(--paper-2)', border: '1px solid var(--rule-soft)', fontSize: 11,
            }}
          >
            <span>Done ✓ ({done.length})</span>
            <span aria-hidden="true">{showDone ? '▴' : '▾'}</span>
          </button>
          {showDone && done.map(card)}
        </>
      )}
    </div>
  );
}


// ─── Project sheet (add / edit) ────────────────────────────────────────────

function ProjectSheet({ project, focus, onFocus, onUnfocus, onSave, onDelete, onClose }) {
  const isNew = !project.id;

  const [name,      setName]      = React.useState(project.name          || '');
  const [category,  setCategory]  = React.useState(project.category      || '');
  const [status,    setStatus]    = React.useState(project.status        || 'dreaming');
  const [estCost,   setEstCost]   = React.useState(project.estimatedCost || '');
  const [quotes,    setQuotes]    = React.useState(() => projectQuotes(project));
  const quotedCost = chosenAmount(quotes);   // the chosen quote is the project's quoted cost
  const [confirmFocus, setConfirmFocus] = React.useState(false);
  const isFocus = !!(focus && project.id && focus.id === project.id);
  const [notes,     setNotes]     = React.useState(project.notes         || '');
  const [confirmDel,setConfirmDel]= React.useState(false);
  const [error,     setError]     = React.useState('');

  function handleSave() {
    if (!name.trim()) { setError('Give this project a name.'); return; }
    setError('');
    const data = {
      name:          name.trim(),
      category,
      status,
      estimatedCost: parseCost(estCost),
      quotedCost,
      quotes,
      notes:         notes.trim(),
    };
    if (project.id) data.id = project.id;
    onSave(data);
  }

  const chipBtn = (active, onClick, children, activeColor = 'var(--olive)', activeBorder = 'var(--olive)') => ({
    display: 'flex', alignItems: 'center', gap: 5,
    padding: '6px 12px',
    border: `1px solid ${active ? activeBorder : 'var(--rule)'}`,
    borderRadius: 0,
    background: active ? `color-mix(in oklch, var(--accent) 12%, transparent)` : 'var(--card)',
    fontFamily: 'var(--pen)', fontSize: 13,
    color: active ? activeColor : 'var(--ink-soft)',
    cursor: 'pointer', transition: 'all .1s',
  });

  const inputSty = {
    border: '1px solid var(--rule)', borderRadius: 0,
    padding: '9px 12px', fontFamily: 'var(--pen)', fontSize: 14,
    color: 'var(--ink)', background: 'var(--card)',
    outline: 'none', width: '100%',
  };

  return (
    <div className="modal-backdrop"
      style={{
        position: 'fixed', inset: 0, zIndex: 200,
        background: 'oklch(21% 0.045 262 / 0.55)', backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
      }}
    >
      <div style={{
        background: 'var(--paper)', borderTop: '5px solid var(--navy)', borderRadius: 0,
        padding: '20px 18px 36px', width: '100%', maxWidth: 500,
        maxHeight: '92vh', overflowY: 'auto',
      }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <span style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 20, color: 'var(--ink)' }}>
            {isNew ? '＋ New project' : 'Edit project'}
          </span>
          <button
            onClick={onClose}
            style={{ background: 'none', border: 'none', fontSize: 18, cursor: 'pointer', color: 'var(--ink-fade)', lineHeight: 1, padding: 4 }}
          >✕</button>
        </div>

        {/* Project name */}
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontFamily: 'var(--hand)', fontSize: 15, color: 'var(--ink-soft)', display: 'block', marginBottom: 5 }}>
            What's the project?
          </label>
          <input
            style={inputSty}
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Kitchen backsplash, fix the deck..."
            autoFocus={isNew}
          />
          {error && <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--terracotta)', marginTop: 4 }}>{error}</div>}
        </div>

        {/* Category */}
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontFamily: 'var(--hand)', fontSize: 15, color: 'var(--ink-soft)', display: 'block', marginBottom: 8 }}>
            Where in the house?
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {CATEGORIES.map(cat => (
              <button
                key={cat.id}
                onClick={() => setCategory(category === cat.id ? '' : cat.id)}
                style={chipBtn(category === cat.id, null, null)}
              >
                <span>{cat.emoji}</span> {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Status */}
        <div style={{ marginBottom: 18 }}>
          <label style={{ fontFamily: 'var(--hand)', fontSize: 15, color: 'var(--ink-soft)', display: 'block', marginBottom: 8 }}>
            Status
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {STATUSES.map(s => (
              <button
                key={s.id}
                onClick={() => setStatus(s.id)}
                style={{
                  padding: '6px 14px',
                  border: `1px solid ${status === s.id ? s.border : 'var(--rule)'}`,
                  borderRadius: 0,
                  background: status === s.id ? s.bg : 'var(--card)',
                  fontFamily: 'var(--pen)', fontSize: 13,
                  color: status === s.id ? s.color : 'var(--ink-soft)',
                  cursor: 'pointer', transition: 'all .1s',
                }}
              >{s.label}</button>
            ))}
          </div>
          {status === 'in-progress' && (
            <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-fade)', marginTop: 6 }}>
              Work in progress — project gets a terracotta accent on the card
            </div>
          )}
        </div>

        {/* Cost section */}
        <div style={{
          margin: '4px -18px 18px',
          padding: '16px 18px',
          background: 'var(--paper-2)',
          borderTop: '1px solid var(--rule-soft)',
          borderBottom: '1px solid var(--rule-soft)',
        }}>
          <div style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 17, color: 'var(--ink)', marginBottom: 14 }}>
            What will this cost?
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {/* Estimated cost */}
            <div>
              <label style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-fade)', display: 'block', marginBottom: 6 }}>
                Your estimate
              </label>
              <div style={{ position: 'relative' }}>
                <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', fontFamily: 'var(--mono)', fontSize: 14, color: 'var(--ink-soft)' }}>$</span>
                <input
                  type="number" min="0"
                  style={{ ...inputSty, paddingLeft: 22 }}
                  value={estCost}
                  onChange={e => setEstCost(e.target.value)}
                  placeholder="0"
                />
              </div>
              <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-fade)', marginTop: 4 }}>
                What you think it'll run
              </div>
            </div>

            {/* Chosen quote */}
            <div>
              <label style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-fade)', display: 'block', marginBottom: 6 }}>
                Chosen quote
              </label>
              <div data-testid="chosen-quote" style={{ padding: '9px 0', fontFamily: 'var(--mono)', fontSize: 14, color: 'var(--ink)' }}>
                {quotedCost ? fmtCost(quotedCost) : '—'}
              </div>
            </div>
          </div>

          <div style={{ marginTop: 14 }}>
            <QuotesEditor quotes={quotes} onChange={setQuotes} />
          </div>

          {/* Live cost comparison */}
          {(parseCost(estCost) || parseCost(quotedCost)) && (
            <div style={{ marginTop: 12, padding: '8px 12px', background: 'var(--card)', borderRadius: 0 }}>
              <CostDisplay estimated={estCost} quoted={quotedCost} />
            </div>
          )}
        </div>

        {/* Notes / details */}
        <div style={{ marginBottom: 22 }}>
          <label style={{ fontFamily: 'var(--hand)', fontSize: 15, color: 'var(--ink-soft)', display: 'block', marginBottom: 5 }}>
            Details &amp; notes
          </label>
          <textarea
            className="notes-textarea"
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="What needs doing, materials needed, contractor contacts, links to inspiration..."
            style={{ minHeight: 100 }}
          />
          <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-fade)', marginTop: 4 }}>
            Update as you learn more — this is a living document for the project
          </div>
        </div>

        {/* Focus */}
        {!isNew && project.status !== 'done' && (
          <div style={{ marginBottom: 18, padding: '12px', background: 'var(--paper-2)', border: '1px solid var(--rule-soft)' }}>
            {isFocus ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>★ This is our focus</span>
                <button type="button" onClick={onUnfocus} style={quietBtn}>Take out of focus</button>
              </div>
            ) : !confirmFocus ? (
              <button
                type="button"
                onClick={() => (focus ? setConfirmFocus(true) : onFocus(project))}
                style={{ width: '100%', padding: '10px', borderRadius: 0, border: '1px solid var(--navy)', background: 'var(--navy)', color: 'var(--paper)', fontFamily: 'var(--pen)', fontSize: 14, cursor: 'pointer' }}
              >★ Make this our focus</button>
            ) : (
              <div data-testid="confirm-replace">
                <div style={{ fontFamily: 'var(--pen)', fontSize: 14, color: 'var(--ink)', marginBottom: 10, lineHeight: 1.45 }}>
                  “{project.name}” will replace “{focus.name}” as our focus. {focus.name} keeps everything it has and its focus history.
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => onFocus(project)} style={{ flex: 1, padding: '9px', borderRadius: 0, border: '1px solid var(--navy)', background: 'var(--navy)', color: 'var(--paper)', fontFamily: 'var(--pen)', fontSize: 13, cursor: 'pointer' }}>Yes, replace it</button>
                  <button type="button" onClick={() => setConfirmFocus(false)} style={{ flex: 1, padding: '9px', borderRadius: 0, border: '1px solid var(--rule)', background: 'none', color: 'var(--ink-soft)', fontFamily: 'var(--pen)', fontSize: 13, cursor: 'pointer' }}>Keep current focus</button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* History */}
        {!isNew && (project.stageHistory || []).length > 0 && (
          <div style={{ marginBottom: 16 }} data-testid="stage-history">
            <span style={smallLabel}>Stage history</span>
            {project.stageHistory.map((c, i) => (
              <div key={i} style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-soft)', padding: '3px 0' }}>{stageChangeLine(c)}</div>
            ))}
          </div>
        )}
        {!isNew && (project.focusHistory || []).length > 0 && (
          <div style={{ marginBottom: 18 }} data-testid="focus-history">
            <span style={smallLabel}>Focus history</span>
            {project.focusHistory.map((p, i) => (
              <div key={i} style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-soft)', padding: '3px 0' }}>{focusPeriodLine(p)}</div>
            ))}
          </div>
        )}

        {/* Save */}
        <button
          onClick={handleSave}
          style={{
            width: '100%', padding: '11px',
            border: 'none', borderRadius: 0,
            background: 'var(--olive)', color: '#f7f5e6',
            fontFamily: 'var(--pen)', fontSize: 15,
            cursor: 'pointer',
          }}
        >
          {isNew ? '＋ Add project' : 'Save changes'}
        </button>

        {/* Delete */}
        {!isNew && (
          <div style={{ marginTop: 12 }}>
            {!confirmDel ? (
              <button
                onClick={() => setConfirmDel(true)}
                style={{
                  width: '100%', padding: '8px',
                  background: 'none', border: '1px solid var(--rule-soft)',
                  borderRadius: 0, fontFamily: 'var(--pen)', fontSize: 13,
                  color: 'var(--ink-fade)', cursor: 'pointer',
                }}
              >Delete project</button>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => onDelete(project.id)}
                  style={{
                    flex: 1, padding: '8px',
                    background: 'none', border: '1px solid var(--terracotta)',
                    borderRadius: 0, fontFamily: 'var(--pen)', fontSize: 13,
                    color: 'var(--terracotta)', cursor: 'pointer',
                  }}
                >Yes, delete</button>
                <button
                  onClick={() => setConfirmDel(false)}
                  style={{
                    flex: 1, padding: '8px',
                    background: 'none', border: '1px solid var(--rule-soft)',
                    borderRadius: 0, fontFamily: 'var(--pen)', fontSize: 13,
                    color: 'var(--ink-soft)', cursor: 'pointer',
                  }}
                >Keep it</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Summary bar ───────────────────────────────────────────────────────────

function SummaryBar({ projects }) {
  if (!projects.length) return null;

  const active      = projects.filter(p => p.status !== 'done');
  const inProgress  = projects.filter(p => p.status === 'in-progress');
  const quoted      = projects.filter(p => p.status === 'quoted');
  const totalEst    = active.reduce((sum, p) => sum + (parseCost(p.estimatedCost) || 0), 0);
  const totalQuoted = active.reduce((sum, p) => sum + (parseCost(p.quotedCost)    || 0), 0);

  return (
    <div style={{
      margin: '0 16px 4px',
      padding: '10px 14px',
      background: 'var(--paper-2)',
      border: '1px solid var(--rule)',
      borderRadius: 0,
      display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center',
    }}>
      <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)' }}>
        {active.length} active project{active.length !== 1 ? 's' : ''}
      </span>
      {inProgress.length > 0 && (
        <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--terracotta)' }}>
          {inProgress.length} in progress
        </span>
      )}
      {quoted.length > 0 && (
        <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)' }}>
          {quoted.length} quoted
        </span>
      )}
      {totalEst > 0 && (
        <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-soft)' }}>
          est. {fmtCost(totalEst)}
          {totalQuoted > 0 && totalQuoted !== totalEst && (
            <span style={{ color: totalQuoted > totalEst ? 'var(--terracotta)' : 'var(--olive)', marginLeft: 4 }}>
              → {fmtCost(totalQuoted)} quoted
            </span>
          )}
        </span>
      )}
    </div>
  );
}

// ─── Quotes editor (project sheet + focus card) ────────────────────────────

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

function QuotesEditor({ quotes, onChange }) {
  const [draft, setDraft] = React.useState(null); // null = form closed
  const [error, setError] = React.useState('');

  function openNew()   { setError(''); setDraft({ id: '', from: '', amount: '', date: todayStr(), note: '' }); }
  function openEdit(q) { setError(''); setDraft({ id: q.id, from: q.from || '', amount: q.amount || '', date: q.date || '', note: q.note || '' }); }
  function saveDraft() {
    const amount = parseCost(draft.amount);
    if (!amount) { setError('Enter the quote amount.'); return; }
    const fields = { from: draft.from.trim(), amount, date: draft.date, note: draft.note.trim() };
    onChange(draft.id
      ? quotes.map(q => q.id === draft.id ? { ...q, ...fields } : q)
      : [...quotes, { id: generateId(), chosen: false, ...fields }]);
    setDraft(null);
  }
  function choose(id) { onChange(quotes.map(q => ({ ...q, chosen: q.id === id }))); }
  function remove(id) { onChange(quotes.filter(q => q.id !== id)); }

  return (
    <div data-testid="quotes">
      <span style={smallLabel}>Quotes</span>
      {quotes.length === 0 && !draft && (
        <div style={{ fontFamily: 'var(--pen)', fontSize: 13, color: 'var(--ink-fade)', marginBottom: 8 }}>No quotes yet</div>
      )}
      {quotes.map(q => (
        <div key={q.id} data-testid="quote-row" style={{
          display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '9px 10px', marginBottom: 6,
          background: 'var(--card)', border: `1px solid ${q.chosen ? 'var(--olive)' : 'var(--rule-soft)'}`,
        }}>
          <div style={{ flex: 1, minWidth: 120 }}>
            <div style={{ fontFamily: 'var(--pen)', fontSize: 14, color: 'var(--ink)' }}>
              <strong>{fmtCost(q.amount)}</strong>{q.from ? ` · ${q.from}` : ''}
            </div>
            {(q.date || q.note) && (
              <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-fade)', marginTop: 2 }}>
                {[fmtDateStr(q.date), q.note].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>
          <button
            type="button"
            aria-pressed={!!q.chosen}
            onClick={() => choose(q.id)}
            style={{
              padding: '5px 10px', borderRadius: 0, cursor: 'pointer', fontFamily: 'var(--pen)', fontSize: 12,
              border: '1px solid var(--olive)',
              background: q.chosen ? 'var(--olive)' : 'transparent',
              color: q.chosen ? '#f7f5e6' : 'var(--ink)',
            }}
          >{q.chosen ? '✓ Chosen' : 'Choose'}</button>
          <button type="button" onClick={() => openEdit(q)} style={quietBtn}>Edit</button>
          <button type="button" onClick={() => remove(q.id)} style={quietBtn}>Remove</button>
        </div>
      ))}

      {draft ? (
        <div style={{ padding: 10, background: 'var(--card)', border: '1px solid var(--rule)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,1fr)', gap: 8, marginBottom: 8 }}>
            <input style={fieldSty} aria-label="Who is the quote from" placeholder="Who is it from?" value={draft.from} onChange={e => setDraft({ ...draft, from: e.target.value })} />
            <input style={fieldSty} aria-label="Quote amount" type="number" min="0" placeholder="Amount" value={draft.amount} onChange={e => setDraft({ ...draft, amount: e.target.value })} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.4fr)', gap: 8 }}>
            <input style={fieldSty} aria-label="Date received" type="date" value={draft.date} onChange={e => setDraft({ ...draft, date: e.target.value })} />
            <input style={fieldSty} aria-label="Quote note" placeholder="Note (optional)" value={draft.note} onChange={e => setDraft({ ...draft, note: e.target.value })} />
          </div>
          {error && <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--terracotta)', marginTop: 6 }}>{error}</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button type="button" onClick={saveDraft} style={{ padding: '7px 14px', border: '1px solid var(--olive)', borderRadius: 0, background: 'var(--olive)', color: '#f7f5e6', fontFamily: 'var(--pen)', fontSize: 13, cursor: 'pointer' }}>Save quote</button>
            <button type="button" onClick={() => setDraft(null)} style={quietBtn}>Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={openNew} style={{ padding: '7px 14px', border: '1px dashed var(--ink-soft)', borderRadius: 0, background: 'transparent', color: 'var(--ink)', fontFamily: 'var(--pen)', fontSize: 13, cursor: 'pointer' }}>＋ Add a quote</button>
      )}
    </div>
  );
}

// ─── Lifecycle track ───────────────────────────────────────────────────────

function StageTrack({ status }) {
  const at = STAGES.indexOf(status || 'dreaming');
  return (
    <ol data-testid="stage-track" style={{ listStyle: 'none', margin: '16px 0 0', padding: 0, display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 4 }}>
      {STAGES.map((s, i) => {
        const state = status === 'done' || i < at ? 'passed' : i === at ? 'current' : 'ahead';
        return (
          <li key={s} data-stage={s} data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
            <div style={{
              height: 6,
              background: state === 'ahead' ? 'transparent' : 'var(--accent)',
              border: '1px solid ' + (state === 'ahead' ? 'color-mix(in oklch, var(--paper) 45%, transparent)' : 'var(--accent)'),
              opacity: state === 'passed' ? 0.55 : 1,
            }} />
            <div style={{
              marginTop: 6, fontFamily: 'var(--sans)', fontSize: 11, lineHeight: 1.2,
              fontWeight: state === 'current' ? 800 : 500,
              color: state === 'ahead' ? 'color-mix(in oklch, var(--paper) 60%, transparent)' : 'var(--paper)',
            }}>{statusInfo(s).label}</div>
          </li>
        );
      })}
    </ol>
  );
}

// ─── Focus card: the household's one project to finish next ────────────────

const focusShell = {
  margin: '14px 16px 4px', padding: '18px 18px 20px',
  background: 'var(--navy)', color: 'var(--paper)', borderTop: '6px solid var(--accent)',
};
const focusEyebrow = { fontFamily: 'var(--sans)', fontWeight: 800, fontSize: 12, letterSpacing: '0.04em', color: 'var(--accent)' };
const focusTitle = { fontFamily: 'var(--hand)', fontWeight: 800, fontSize: 'clamp(24px, 6vw, 32px)', lineHeight: 1.08, margin: '6px 0 6px', color: 'var(--paper)' };
const focusMeta = { fontFamily: 'var(--mono)', fontSize: 12, color: 'color-mix(in oklch, var(--paper) 78%, transparent)', display: 'flex', flexWrap: 'wrap', gap: '2px 14px' };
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

function FocusCard({ project, onOpen, onPatch, onAdvance }) {
  const status = project.status || 'dreaming';
  const period = openFocusPeriod(project);
  const times = (project.focusHistory || []).length;
  const room = categoryInfo(project.category);
  const quotes = projectQuotes(project);
  const tasks = project.tasks || [];
  const undone = tasks.filter(t => !t.done).length;

  const [estimate, setEstimate] = React.useState(project.estimatedCost || '');
  const [taskText, setTaskText] = React.useState('');
  const [confirmDone, setConfirmDone] = React.useState(false);
  React.useEffect(() => { setEstimate(project.estimatedCost || ''); }, [project.id, project.estimatedCost]);
  React.useEffect(() => { setConfirmDone(false); }, [project.id, status]);

  const ready =
    status === 'dreaming' ? !!parseCost(estimate) :
    status === 'planning' ? !!chosenAmount(quotes) :
    status === 'quoted'   ? !!project.startDate :
    true;

  function commitEstimate() {
    const v = parseCost(estimate);
    if (v !== parseCost(project.estimatedCost)) onPatch({ estimatedCost: v });
  }
  function advance() {
    if (!ready) return;
    if (status === 'in-progress' && undone > 0 && !confirmDone) { setConfirmDone(true); return; }
    onAdvance(status === 'dreaming' ? { estimatedCost: parseCost(estimate) } : {});
  }
  function addTask() {
    const text = taskText.trim();
    if (!text) return;
    onPatch({ tasks: [...tasks, { id: generateId(), text, done: false }] });
    setTaskText('');
  }
  function toggleTask(id) { onPatch({ tasks: tasks.map(t => t.id === id ? { ...t, done: !t.done } : t) }); }
  function removeTask(id) { onPatch({ tasks: tasks.filter(t => t.id !== id) }); }

  const est = parseCost(project.estimatedCost), quo = parseCost(project.quotedCost);

  return (
    <section data-testid="focus-card" aria-label="Our focus" style={focusShell}>
      <div role="button" tabIndex={0} aria-label={`Open ${project.name}`} onClick={onOpen} onKeyDown={e => { if (e.key === 'Enter') onOpen(); }} style={{ cursor: 'pointer' }}>
        <div style={focusEyebrow}>
          ★ Our focus{times > 1 ? ` · Back in focus · ${ordinal(times)} time` : ''}
        </div>
        <h2 style={focusTitle}>{project.name}</h2>
        <div style={focusMeta}>
          {room && <span>{room.label}</span>}
          {costLine(project) && <span>{costLine(project)}</span>}
          {period && <span data-testid="focus-days">In focus for {daysLabel(daysBetween(period.startedAt, Date.now()))}</span>}
        </div>
      </div>

      <StageTrack status={status} />

      <div style={stepPanel} data-testid="focus-step">
        {status === 'dreaming' && (
          <>
            <div style={stepTitle}>Next: put a number on it</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 10 }}>
              <div>
                <label style={smallLabel} htmlFor="focus-estimate">Your estimate ($)</label>
                <input id="focus-estimate" style={fieldSty} type="number" min="0" placeholder="0" value={estimate}
                  onChange={e => setEstimate(e.target.value)} onBlur={commitEstimate} />
              </div>
              <div>
                <label style={smallLabel} htmlFor="focus-room">Room</label>
                <select id="focus-room" style={fieldSty} value={room ? project.category : ''} onChange={e => onPatch({ category: e.target.value })}>
                  <option value="">No room yet</option>
                  {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </div>
            </div>
          </>
        )}

        {status === 'planning' && (
          <>
            <div style={stepTitle}>Next: get quotes and choose one</div>
            <QuotesEditor quotes={quotes} onChange={qs => onPatch({ quotes: qs, quotedCost: chosenAmount(qs) })} />
          </>
        )}

        {status === 'quoted' && (
          <>
            <div style={stepTitle}>Next: commit to a start date</div>
            <div data-testid="quote-vs-estimate" style={{ fontFamily: 'var(--pen)', fontSize: 14, color: 'var(--ink-soft)', marginBottom: 12 }}>
              {quo ? <>Chosen quote <strong style={{ color: 'var(--ink)' }}>{fmtCost(quo)}</strong></> : 'No quote chosen'}
              {quo && est ? <> against an estimate of <strong style={{ color: 'var(--ink)' }}>{fmtCost(est)}</strong> ({pctDiff(est, quo)})</> : null}
            </div>
            <label style={smallLabel} htmlFor="focus-start">Start date</label>
            <input id="focus-start" style={{ ...fieldSty, maxWidth: 220 }} type="date" value={project.startDate || ''} onChange={e => onPatch({ startDate: e.target.value })} />
          </>
        )}

        {status === 'in-progress' && (
          <>
            <div style={stepTitle}>Next: finish it</div>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-soft)', marginBottom: 10, display: 'flex', flexWrap: 'wrap', gap: '2px 14px' }}>
              {project.startDate && <span>Started {fmtDateStr(project.startDate)}</span>}
              <span data-testid="task-count">{tasks.length ? `${tasks.length - undone} of ${tasks.length} done` : 'No tasks yet'}</span>
            </div>
            {tasks.map(t => (
              <div key={t.id} data-testid="task-row" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid var(--rule-soft)' }}>
                <input type="checkbox" id={`task-${t.id}`} checked={!!t.done} onChange={() => toggleTask(t.id)} style={{ width: 18, height: 18, margin: 0, accentColor: 'var(--olive)', flexShrink: 0 }} />
                <label htmlFor={`task-${t.id}`} style={{ flex: 1, minWidth: 0, fontFamily: 'var(--pen)', fontSize: 14, color: t.done ? 'var(--ink-fade)' : 'var(--ink)', textDecoration: t.done ? 'line-through' : 'none' }}>{t.text}</label>
                <button type="button" onClick={() => removeTask(t.id)} aria-label={`Remove task ${t.text}`} style={{ ...quietBtn, textDecoration: 'none', fontSize: 14 }}>✕</button>
              </div>
            ))}
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <input style={fieldSty} aria-label="New task" placeholder="Add a task…" value={taskText}
                onChange={e => setTaskText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addTask(); }} />
              <button type="button" onClick={addTask} style={{ padding: '0 14px', border: '1px solid var(--ink-soft)', borderRadius: 0, background: 'transparent', color: 'var(--ink)', fontFamily: 'var(--pen)', fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}>Add</button>
            </div>
          </>
        )}

        {confirmDone ? (
          <div style={{ marginTop: 14 }} data-testid="confirm-done">
            <div style={{ fontFamily: 'var(--pen)', fontSize: 14, color: 'var(--ink)', marginBottom: 8 }}>
              {undone === 1 ? '1 task isn’t ticked off.' : `${undone} tasks aren’t ticked off.`} Mark it done anyway?
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => onAdvance({})} style={{ ...primaryBtn(true), marginTop: 0, flex: 1 }}>Yes, it’s done</button>
              <button type="button" onClick={() => setConfirmDone(false)} style={{ flex: 1, padding: 12, borderRadius: 0, background: 'transparent', border: '1px solid var(--rule)', color: 'var(--ink)', fontFamily: 'var(--pen)', fontSize: 14, cursor: 'pointer' }}>Not yet</button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={advance} disabled={!ready} style={primaryBtn(ready)}>{ADVANCE_LABEL[status]}</button>
        )}
      </div>
    </section>
  );
}

// Shown after the focus project is marked Done, until dismissed or replaced.
function FinishedCard({ project, onPatch, onPickNext, onDismiss, canPickNext }) {
  const h = project.focusHistory || [];
  const last = h[h.length - 1];
  const days = last && last.endedAt ? daysBetween(last.startedAt, last.endedAt) : null;
  const [actual, setActual] = React.useState(project.actualCost || '');
  function commit() {
    const v = parseCost(actual);
    if (v !== parseCost(project.actualCost)) onPatch({ actualCost: v });
  }
  return (
    <section data-testid="finished-card" aria-label="Focus project finished" style={focusShell}>
      <div style={focusEyebrow}>★ Done — we finished it</div>
      <h2 style={focusTitle}>{project.name}</h2>
      <div style={focusMeta}>
        {days !== null && <span data-testid="finished-days">{daysLabel(days)} in focus</span>}
        {costLine(project) && <span>{costLine(project)}</span>}
      </div>
      <StageTrack status="done" />
      <div style={stepPanel}>
        <label style={smallLabel} htmlFor="focus-actual">What did it cost in the end? (optional)</label>
        <input id="focus-actual" style={{ ...fieldSty, maxWidth: 220 }} type="number" min="0" placeholder="0" value={actual}
          onChange={e => setActual(e.target.value)} onBlur={commit} />
        <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
          {canPickNext && (
            <button type="button" onClick={() => { commit(); onPickNext(); }} style={{ ...primaryBtn(true), marginTop: 0, flex: '1 1 180px', width: 'auto' }}>Pick our next focus</button>
          )}
          <button type="button" onClick={() => { commit(); onDismiss(); }} style={{ flex: '1 1 100px', padding: 12, borderRadius: 0, background: 'transparent', border: '1px solid var(--rule)', color: 'var(--ink)', fontFamily: 'var(--pen)', fontSize: 14, cursor: 'pointer' }}>Close</button>
        </div>
      </div>
    </section>
  );
}

function FocusInvite({ onPick }) {
  return (
    <section data-testid="focus-invite" style={{
      margin: '14px 16px 4px', padding: '14px 16px', border: '1px dashed var(--ink-soft)',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
    }}>
      <div>
        <div style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 17, color: 'var(--ink)' }}>What are we tackling next?</div>
        <div style={{ fontFamily: 'var(--pen)', fontSize: 13, color: 'var(--ink-soft)', marginTop: 2 }}>Pick one project for the whole family to get behind.</div>
      </div>
      <button type="button" onClick={onPick} style={{ padding: '8px 16px', border: '1px solid var(--navy)', borderRadius: 0, background: 'var(--navy)', color: 'var(--paper)', fontFamily: 'var(--pen)', fontSize: 14, cursor: 'pointer' }}>Pick our focus</button>
    </section>
  );
}

function FocusPicker({ projects, onPick, onClose }) {
  return (
    <div className="modal-backdrop" style={{ position: 'fixed', inset: 0, zIndex: 210, background: 'oklch(21% 0.045 262 / 0.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div role="dialog" aria-label="Pick our focus" style={{ background: 'var(--paper)', borderTop: '5px solid var(--navy)', padding: '20px 18px 30px', width: '100%', maxWidth: 500, maxHeight: '80vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <span style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 20, color: 'var(--ink)' }}>Pick our focus</span>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 18, cursor: 'pointer', color: 'var(--ink-fade)', lineHeight: 1, padding: 4 }}>✕</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[...projects].sort(byStatus).map(p => (
            <button type="button" key={p.id} onClick={() => onPick(p)} style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, textAlign: 'left',
              padding: '12px', borderRadius: 0, cursor: 'pointer', background: 'var(--card)', border: '1px solid var(--rule-soft)',
            }}>
              <span style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 16, color: 'var(--ink)' }}>{p.name}</span>
              <StatusBadge status={p.status} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── App root ─────────────────────────────────────────────────────────────

function HomeApp() {
  const { household, user } = useHomeAuth();
  const householdId = household?.id;
  const by = whoName(user);

  const [projects, setProjects] = React.useState(() => loadProjectsLocal());
  const [meta,     setMeta]     = React.useState(() => loadHomeMetaLocal());
  const [sheet,    setSheet]    = React.useState(null);
  const [picking,  setPicking]  = React.useState(false);
  const [arrange,  setArrange]  = React.useState(() => {
    try { return localStorage.getItem(ARRANGE_KEY) || 'status'; } catch { return 'status'; }
  });

  // Real-time Firestore subscriptions
  React.useEffect(() => {
    if (!householdId) return;
    const u1 = subscribeProjects(householdId, setProjects);
    const u2 = subscribeHomeMeta(householdId, setMeta);
    return () => { u1 && u1(); u2 && u2(); };
  }, [householdId]);

  const focus    = projects.find(p => p.id === meta.focusProjectId && p.status !== 'done') || null;
  const finished = !focus ? (projects.find(p => p.id === meta.finishedProjectId) || null) : null;
  const openProjects = projects.filter(p => p.status !== 'done');

  function chooseArrange(id) {
    setArrange(id);
    try { localStorage.setItem(ARRANGE_KEY, id); } catch {}
  }

  function patchProject(id, changes) {
    setProjects(prev => prev.map(p => p.id === id ? { ...p, ...changes } : p));
    updateProject(householdId, id, changes).catch(console.error);
  }
  // Focus pointer + the projects it touches, applied to the screen at once and
  // written as one batch.
  function applyFocus(patches, metaPatch) {
    setProjects(prev => prev.map(p => patches[p.id] ? { ...p, ...patches[p.id] } : p));
    setMeta(m => ({ ...m, ...metaPatch }));
    saveFocusChange(householdId, patches, metaPatch).catch(console.error);
  }

  function makeFocus(next) {
    const patches = {};
    if (focus && focus.id !== next.id) {
      patches[focus.id] = { focusHistory: closeFocusPeriod(focus, { endReason: 'replaced', replacedBy: next.name }) };
    }
    patches[next.id] = { focusHistory: startFocusPeriod(next, by) };
    applyFocus(patches, { focusProjectId: next.id, finishedProjectId: null });
    setSheet(null); setPicking(false);
  }
  function unfocus() {
    if (!focus) return;
    applyFocus({ [focus.id]: { focusHistory: closeFocusPeriod(focus, { endReason: 'removed' }) } }, { focusProjectId: null });
    setSheet(null);
  }
  // Marking the focus project Done closes its focus period and leaves the
  // finished card up until someone dismisses it or picks the next one.
  function completeFocus(project, extra) {
    applyFocus({
      [project.id]: {
        ...extra, status: 'done',
        stageHistory: withStageChange(project, 'done', by),
        focusHistory: closeFocusPeriod(project, { endReason: 'completed', stageAtEnd: 'done' }),
      },
    }, { focusProjectId: null, finishedProjectId: project.id });
  }
  function advance(project, extra) {
    const to = nextStage(project.status || 'dreaming');
    if (!to) return;
    if (to === 'done' && focus && project.id === focus.id) { completeFocus(project, extra || {}); return; }
    patchProject(project.id, { ...(extra || {}), status: to, stageHistory: withStageChange(project, to, by) });
  }

  async function handleSave(data) {
    if (data.id) {
      const existing = projects.find(p => p.id === data.id);
      const { id, ...changes } = data;
      const statusChanged = existing && (existing.status || 'dreaming') !== data.status;
      if (statusChanged && data.status === 'done' && focus && focus.id === id) {
        completeFocus(existing, changes);
      } else {
        if (statusChanged) changes.stageHistory = withStageChange(existing, data.status, by);
        patchProject(id, changes);
      }
    } else {
      addProject(householdId, data).catch(console.error);
    }
    setSheet(null);
  }

  async function handleDelete(id) {
    setProjects(prev => prev.filter(p => p.id !== id));
    deleteProject(householdId, id).catch(console.error);
    if (meta.focusProjectId === id || meta.finishedProjectId === id) {
      const cleared = { focusProjectId: meta.focusProjectId === id ? null : meta.focusProjectId,
                        finishedProjectId: meta.finishedProjectId === id ? null : meta.finishedProjectId };
      setMeta(m => ({ ...m, ...cleared }));
      saveFocusChange(householdId, {}, cleared).catch(console.error);
    }
    setSheet(null);
  }

  function dismissFinished() { applyFocus({}, { finishedProjectId: null }); }

  // Keep the open sheet in step with live data (history, focus).
  const sheetProject = sheet && sheet.id ? (projects.find(p => p.id === sheet.id) || sheet) : sheet;

  return (
    <div style={{ maxWidth: 860, margin: '0 auto', background: 'var(--paper)', minHeight: '100vh' }}>
      <Nav onAdd={() => setSheet({})} />

      <div style={{ paddingBottom: 40 }}>
        {focus && (
          <FocusCard
            project={focus}
            onOpen={() => setSheet(focus)}
            onPatch={changes => patchProject(focus.id, changes)}
            onAdvance={extra => advance(focus, extra)}
          />
        )}
        {finished && (
          <FinishedCard
            key={finished.id}
            project={finished}
            canPickNext={openProjects.length > 0}
            onPatch={changes => patchProject(finished.id, changes)}
            onPickNext={() => setPicking(true)}
            onDismiss={dismissFinished}
          />
        )}
        {!focus && !finished && openProjects.length > 0 && <FocusInvite onPick={() => setPicking(true)} />}

        {projects.length > 0 && (
          <div style={{ padding: '14px 0 6px' }}>
            <SummaryBar projects={projects} />
          </div>
        )}
        <ProjectList
          projects={projects.filter(p => !focus || p.id !== focus.id)}
          hasAny={projects.length > 0}
          arrange={arrange}
          onArrange={chooseArrange}
          onEdit={p => setSheet(p)}
          onAdd={() => setSheet({})}
        />
      </div>

      {sheet !== null && (
        <ProjectSheet
          key={sheet.id || 'new'}
          project={sheetProject}
          focus={focus}
          onFocus={makeFocus}
          onUnfocus={unfocus}
          onSave={handleSave}
          onDelete={handleDelete}
          onClose={() => setSheet(null)}
        />
      )}
      {picking && (
        <FocusPicker projects={openProjects} onPick={makeFocus} onClose={() => setPicking(false)} />
      )}
    </div>
  );
}

function HomeRoot() {
  return (
    <HomeAuthProvider>
      <HomeApp />
    </HomeAuthProvider>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<HomeRoot />);
