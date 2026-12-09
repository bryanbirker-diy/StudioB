/* ours — suite hub
   Mobile-first. DeskShell adds rails at ≥768px / ≥1024px.
   The center column is identical at every width. */

// ─── Auth imports (from shared firebase-auth.jsx) ─────────────────────────
const { AuthProvider, useAuth, InviteCodeBanner, ACCENT_PRESETS, applyAccent,
  getFamilyMembers, FAMILY_COLORS, familyColorById, saveFamilyMembers,
  isHouseholdAdmin, saveAdminUids } = window._oursAuth;

// ─── Helpers ──────────────────────────────────────────────────────────────

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function readPantryStats() {
  try {
    const plan = JSON.parse(localStorage.getItem('pm_plan') || 'null');
    const recipes = JSON.parse(localStorage.getItem('pm_recipes') || '[]');
    if (!plan || !plan.slots) return null;
    const total = plan.slots.length;
    const filled = plan.slots.filter(s => s.status && s.status !== 'empty').length;
    const eatOut = plan.slots.filter(s =>
      s.status === 'eat_out' || s.status === 'going_out'
    ).length;
    // rough ingredient count from filled recipe slots
    const recipeMap = Object.fromEntries(recipes.map(r => [r.id, r]));
    const ingredientSet = new Set();
    plan.slots.forEach(s => {
      if (s.status === 'recipe' && s.recipe_id) {
        const r = recipeMap[s.recipe_id];
        if (r && r.ingredients) r.ingredients.forEach(i => ingredientSet.add(i.toLowerCase()));
      }
    });
    return { total, filled, eatOut, ingredients: ingredientSet.size, recipes: recipes.length };
  } catch { return null; }
}

// ─── Clock watermark ──────────────────────────────────────────────────────

function ClockWatermark() {
  return (
    <svg
      viewBox="0 0 100 100"
      style={{
        position: 'absolute', top: 0, right: 0,
        width: 110, height: 110,
        opacity: 0.07,
        pointerEvents: 'none',
        overflow: 'visible',
      }}
      aria-hidden="true"
    >
      {/* Face */}
      <circle cx="50" cy="50" r="44" fill="none" stroke="var(--ink)" strokeWidth="2" />
      {/* Hour ticks */}
      {Array.from({ length: 12 }).map((_, i) => {
        const angle = (i * 30 - 90) * (Math.PI / 180);
        const x1 = 50 + 38 * Math.cos(angle), y1 = 50 + 38 * Math.sin(angle);
        const x2 = 50 + 44 * Math.cos(angle), y2 = 50 + 44 * Math.sin(angle);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--ink)" strokeWidth={i % 3 === 0 ? 2 : 1} />;
      })}
      {/* Hour hand ~10 */}
      <line x1="50" y1="50" x2="27" y2="22" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
      {/* Minute hand ~02 */}
      <line x1="50" y1="50" x2="71" y2="20" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" />
      {/* Center dot */}
      <circle cx="50" cy="50" r="3" fill="var(--ink)" />
    </svg>
  );
}

// ─── Wordmark ─────────────────────────────────────────────────────────────

function OursMark({ size = 'md', inline = false }) {
  const sizes = { sm: { mark: 20, tag: 11 }, md: { mark: 28, tag: 13 }, lg: { mark: 38, tag: 15 } };
  const s = sizes[size] || sizes.md;
  return (
    <div style={{ display: inline ? 'inline-flex' : 'flex', alignItems: 'baseline', gap: 10 }}>
      <span style={{
        fontFamily: 'var(--sans)',
        fontWeight: 900,
        fontSize: s.mark,
        letterSpacing: '-0.02em',
        color: 'var(--navy)',
        lineHeight: 1,
        textTransform: 'uppercase',
      }}>Ours<span style={{ color: 'var(--accent)' }}>.</span></span>
      <span style={{
        fontFamily: 'var(--sans)',
        fontWeight: 700,
        fontSize: s.tag,
        color: 'var(--ink-2)',
        letterSpacing: '0.16em',
        textTransform: 'uppercase',
        lineHeight: 1,
      }}>where our hours go</span>
    </div>
  );
}

// ─── Product icon ─────────────────────────────────────────────────────────

const PRODUCTS = [
  {
    id: 'pantry',
    name: 'Our Pantry',
    letter: 'P',
    color: 'var(--brown)',
    border: '#4a3a25',
    tagline: 'Plan meals → groceries. Pantry-aware.',
    href: 'projects/Pantry/',
    live: true,
  },
  {
    id: 'exploring',
    name: 'Our Exploring',
    letter: 'E',
    color: 'var(--terracotta)',
    border: '#5a3a20',
    tagline: 'Fly, drive, hike — all your adventures.',
    href: 'projects/Exploring/',
    live: true,
  },
  {
    id: 'home',
    name: 'Our Home',
    letter: 'H',
    color: 'var(--olive)',
    border: '#3e4823',
    tagline: 'Projects, fixes, and what they\'ll cost.',
    href: 'projects/Home/',
    live: true,
  },
  {
    id: 'money',
    name: 'Our Money',
    letter: '$',
    color: 'var(--navy)',
    border: 'var(--navy)',
    tagline: 'Subscriptions, bills, and where it goes.',
    href: 'projects/Money/',
    live: true,
  },
  {
    id: 'chores',
    name: 'Our Chores',
    letter: 'C',
    color: 'var(--navy)',
    border: 'var(--navy)',
    tagline: 'Who\'s doing what — and what it\'s worth.',
    href: 'projects/Chores/',
    live: true,
  },
];

function ProductIcon({ letter, color, border }) {
  return (
    <div style={{
      width: 48, height: 48, flexShrink: 0,
      background: color,
      border: `1.5px solid ${border}`,
      borderRadius: '10px 13px 9px 12px / 11px 10px 13px 10px',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      boxShadow: '1.5px 2px 0 rgba(43,38,32,0.18)',
      color: '#fdf9f0',
      fontFamily: 'var(--hand)',
      fontWeight: 700,
      fontSize: 20,
    }}>
      {letter}
    </div>
  );
}

// Our Exploring's line on the hub (EXPL-HUB-001, EXPL-MEM-002): worked out by
// the same helper Exploring uses (shared/exploring-status.js). Shows the cached
// copy at once, then refreshes it from Firestore once.
function readExploringStatus(trips, meta) {
  const T = window.OursTrips;
  if (!T) return null;
  const memory = T.onThisDay(trips);
  let dismissed = false;
  try { dismissed = !!memory && localStorage.getItem('ex_otd_dismissed') === `${T.today()}:${memory.trip.id}`; } catch (e) {}
  return {
    line: T.hubLine(trips, meta),
    memory: memory && !dismissed ? `${T.yearsAgoLabel(memory.years)}: ${memory.trip.name}` : null,
  };
}
function useExploringStatus(household) {
  const T = window.OursTrips;
  const [status, setStatus] = React.useState(() => {
    if (!T) return null;
    const c = T.readCache();
    return readExploringStatus(c.trips, c.meta);
  });
  const householdId = household && household.id;
  React.useEffect(() => {
    if (!T || !householdId || typeof db === 'undefined') return;
    let live = true;
    Promise.all([
      db.collection(`households/${householdId}/trips`).get(),
      db.doc(`households/${householdId}/meta/exploring`).get(),
    ]).then(([tripsSnap, metaSnap]) => {
      const trips = tripsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      const meta = metaSnap.exists ? metaSnap.data() : {};
      try {
        localStorage.setItem(T.TRIPS_KEY, JSON.stringify(trips));
        localStorage.setItem(T.META_KEY, JSON.stringify({
          spotlightTripId: meta.spotlightTripId || null, finishedTripId: meta.finishedTripId || null,
          usualPrep: Array.isArray(meta.usualPrep) ? meta.usualPrep : null,
        }));
      } catch (e) {}
      if (live) setStatus(readExploringStatus(trips, meta));
    }).catch(() => { /* keep the cached line */ });
    return () => { live = false; };
  }, [householdId]);
  return status;
}

function ProductCard({ product, index, stats, exploring, onClick }) {
  const statusLine = React.useMemo(() => {
    if (!product.live) return 'Coming soon';
    if (product.id === 'exploring' && exploring) {
      return (
        <span data-testid="exploring-status">
          {exploring.line}
          {exploring.memory && <span data-testid="exploring-memory" style={{ display: 'block', marginTop: 2 }}>{exploring.memory}</span>}
        </span>
      );
    }
    if (product.id === 'pantry' && stats) {
      const parts = [];
      if (stats.filled !== undefined) parts.push(`${stats.filled}/${stats.total} meals set`);
      if (stats.ingredients) parts.push(`${stats.ingredients} to buy`);
      if (!parts.length) return 'No plan yet — tap to start';
      return parts.map((p, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span style={{ margin: '0 5px', opacity: 0.4 }}>•</span>}
          {p}
        </React.Fragment>
      ));
    }
    return null;
  }, [product, stats, exploring]);

  return (
    <div
      onClick={onClick}
      style={{
        display: 'grid', gridTemplateColumns: 'auto 1fr auto',
        alignItems: 'center', gap: 18,
        padding: '20px 4px',
        borderBottom: '1px solid var(--rule)',
        cursor: product.live ? 'pointer' : 'default',
        transition: 'background-color 0.4s var(--ease)',
        position: 'relative',
        opacity: product.live ? 1 : 0.5,
      }}
      onMouseEnter={e => { if (product.live) e.currentTarget.style.background = 'var(--paper-2)'; }}
      onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
    >
      <div style={{
        fontFamily: 'var(--sans)', fontWeight: 900, fontSize: 40,
        lineHeight: 1, letterSpacing: '-0.03em', color: 'var(--rule)',
        fontVariantNumeric: 'tabular-nums',
      }}>
        {String((index ?? 0) + 1).padStart(2, '0')}
      </div>

      <div style={{ minWidth: 0 }}>
        <div style={{
          fontFamily: 'var(--sans)', fontWeight: 700, fontSize: 17,
          color: 'var(--navy)', lineHeight: 1.1,
          textTransform: 'uppercase', letterSpacing: '-0.01em',
        }}>
          {product.name}
        </div>
        <div style={{
          fontFamily: 'var(--sans)', fontSize: 13,
          color: 'var(--ink-2)', marginTop: 3, lineHeight: 1.35,
        }}>
          {product.tagline}
        </div>
        {statusLine && (
          <div style={{
            fontFamily: 'var(--sans)', fontSize: 11, fontWeight: 600,
            color: 'var(--ink-fade)', marginTop: 6, letterSpacing: '0.03em',
          }}>
            {statusLine}
          </div>
        )}
      </div>

      {product.live && (
        <span style={{ color: 'var(--accent)', fontSize: 22, lineHeight: 1 }}>→</span>
      )}
    </div>
  );
}

// ─── Summary pills ("This week, between us") ─────────────────────────────

function SummaryPill({ label }) {
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      padding: '6px 12px',
      background: 'var(--card)',
      border: '1px solid var(--rule)',
      borderRadius: 0,
      fontFamily: 'var(--sans)',
      fontWeight: 600, fontSize: 11,
      letterSpacing: '0.06em', textTransform: 'uppercase',
      color: 'var(--ink-soft)',
      boxShadow: 'none',
      whiteSpace: 'nowrap',
    }}>
      {label}
    </div>
  );
}

// ─── Bottom tabbar (suite-level) ─────────────────────────────────────────

const NAVIGABLE_TABS = new Set(['home', 'settings']);

function BottomTabBar({ active = 'home', onTabChange }) {
  const tabs = [
    { id: 'home',     label: 'Home',     icon: '⌂' },
    { id: 'calendar', label: 'Calendar', icon: '◻' },
    { id: 'us',       label: 'Us',       icon: '◎' },
    { id: 'settings', label: 'Settings', icon: '⚙' },
  ];
  return (
    <div style={{
      position: 'sticky', bottom: 0,
      display: 'flex', justifyContent: 'space-around',
      padding: '10px 8px max(18px, calc(10px + env(safe-area-inset-bottom)))',
      borderTop: '1.5px solid var(--rule-soft)',
      background: 'var(--paper)',
      zIndex: 20,
    }}>
      {tabs.map(t => {
        const navigable = NAVIGABLE_TABS.has(t.id);
        const isActive  = t.id === active;
        return (
          <div key={t.id}
            onClick={() => navigable && onTabChange?.(t.id)}
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5,
              fontFamily: 'var(--sans)', fontWeight: 700, fontSize: 9,
              letterSpacing: '0.14em', textTransform: 'uppercase',
              color: isActive ? 'var(--accent)' : 'var(--ink-fade)',
              cursor: navigable ? 'pointer' : 'default',
              opacity: navigable ? 1 : 0.38,
              minWidth: 48,
              userSelect: 'none',
              WebkitTapHighlightColor: 'transparent',
            }}
          >
            <div style={{
              width: 22, height: 22,
              border: `1px solid ${isActive ? 'var(--accent)' : 'var(--ink-fade)'}`,
              borderRadius: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 11,
              background: isActive ? 'var(--accent)' : 'transparent',
              color: isActive ? 'var(--paper)' : 'var(--ink-fade)',
            }}>
              {t.icon}
            </div>
            {t.label}
          </div>
        );
      })}
    </div>
  );
}

// ─── Left rail (desktop ≥1024px) ─────────────────────────────────────────

function LeftRail({ activeProduct, household, user }) {
  const [copied, setCopied] = React.useState(false);

  function copyCode() {
    if (!household?.inviteCode) return;
    navigator.clipboard.writeText(household.inviteCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  const memberProfiles = household?.memberProfiles || {};
  const memberList = Object.values(memberProfiles);
  const soloHousehold = (household?.memberUids || []).length < 2;
  const firstName = name => (name || '').split(' ')[0] || name;

  return (
    <div style={{
      width: 220, flexShrink: 0,
      padding: '28px 20px',
      display: 'flex', flexDirection: 'column', gap: 28,
    }}>
      {/* Wordmark */}
      <div style={{ position: 'relative' }}>
        <div style={{
          fontFamily: 'var(--sans)', fontWeight: 900, fontSize: 30,
          color: 'var(--navy)', letterSpacing: '-0.025em',
          textTransform: 'uppercase', lineHeight: 0.92,
        }}>Ours<span style={{ color: 'var(--accent)' }}>.</span></div>
        <div style={{
          fontFamily: 'var(--sans)', fontWeight: 700, fontSize: 10,
          letterSpacing: '0.16em', textTransform: 'uppercase',
          color: 'var(--ink-2)', marginTop: 4,
        }}>where our hours go</div>
        {/* mini clock */}
        <svg viewBox="0 0 100 100" style={{ position: 'absolute', top: -8, right: 0, width: 54, height: 54, opacity: 0.09 }} aria-hidden="true">
          <circle cx="50" cy="50" r="44" fill="none" stroke="var(--ink)" strokeWidth="2.5" />
          {Array.from({ length: 12 }).map((_, i) => {
            const a = (i * 30 - 90) * (Math.PI / 180);
            return <line key={i} x1={50 + 36 * Math.cos(a)} y1={50 + 36 * Math.sin(a)} x2={50 + 44 * Math.cos(a)} y2={50 + 44 * Math.sin(a)} stroke="var(--ink)" strokeWidth={i % 3 === 0 ? 2.5 : 1.5} />;
          })}
          <line x1="50" y1="50" x2="27" y2="22" stroke="var(--ink)" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="50" y1="50" x2="71" y2="20" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="50" cy="50" r="3.5" fill="var(--ink)" />
        </svg>
      </div>

      {/* Suite nav */}
      <div>
        <div style={{ fontFamily: 'var(--sans)', fontWeight: 700, fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--accent)', marginBottom: 10 }}>
          The Suite
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {PRODUCTS.map(p => (
            <div
              key={p.id}
              onClick={() => p.live && p.href && (window.location.href = p.href)}
              style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '7px 10px',
                borderRadius: 0,
                background: activeProduct === p.id ? 'var(--card)' : 'transparent',
                border: activeProduct === p.id ? '1.5px solid var(--rule-soft)' : '1.5px solid transparent',
                cursor: p.live ? 'pointer' : 'default',
                opacity: p.live ? 1 : 0.5,
              }}
            >
              <div style={{
                width: 24, height: 24, borderRadius: 0,
                background: p.color, border: `1px solid ${p.border}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#fdf9f0', fontFamily: 'var(--sans)', fontWeight: 700, fontSize: 12,
                flexShrink: 0,
              }}>
                {p.letter}
              </div>
              <div>
                <div style={{ fontFamily: 'var(--pen)', fontSize: 13, color: 'var(--ink)', lineHeight: 1.1 }}>{p.name}</div>
                <div style={{ fontFamily: 'var(--mono)', fontSize: 9, color: 'var(--ink-fade)' }}>
                  {p.id === 'pantry' ? 'meals → groceries' :
                   p.id === 'exploring' ? 'fly, drive, hike' :
                   p.id === 'money' ? 'bills & subscriptions' :
                   p.id === 'chores' ? 'who\'s doing what' :
                   'projects & costs'}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Household */}
      <div>
        <div style={{ fontFamily: 'var(--sans)', fontWeight: 700, fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--accent)', marginBottom: 8 }}>
          {household?.name || 'Household'}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {memberList.length > 0 ? memberList.map((m, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--pen)', fontSize: 13, color: 'var(--ink-soft)' }}>
              <div style={{ width: 20, height: 20, borderRadius: '50%', border: '1.5px solid var(--rule-soft)', background: 'rgba(255,255,255,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, flexShrink: 0 }}>
                {(m.displayName || '?')[0]}
              </div>
              {firstName(m.displayName)}
            </div>
          )) : user && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--pen)', fontSize: 13, color: 'var(--ink-soft)' }}>
              <div style={{ width: 20, height: 20, borderRadius: '50%', border: '1.5px solid var(--rule-soft)', background: 'rgba(255,255,255,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, flexShrink: 0 }}>
                {(user.displayName || user.email || '?')[0]}
              </div>
              {firstName(user.displayName || user.email)}
            </div>
          )}

          {/* Invite code if solo */}
          {soloHousehold && household?.inviteCode && (
            <div style={{ paddingLeft: 0, marginTop: 4 }}>
              <div style={{ fontFamily: 'var(--pen)', fontSize: 11, color: 'var(--ink-fade)', marginBottom: 4 }}>
                Invite your partner:
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 14, fontWeight: 600, color: 'var(--terracotta)', letterSpacing: '0.15em' }}>
                  {household.inviteCode}
                </span>
                <button onClick={copyCode} style={{
                  background: copied ? 'var(--olive)' : 'transparent',
                  color: copied ? '#fff' : 'var(--ink-fade)',
                  border: `1px solid ${copied ? 'var(--olive)' : 'var(--rule)'}`,
                  borderRadius: 3, padding: '2px 6px',
                  fontFamily: 'var(--pen)', fontSize: 10, cursor: 'pointer',
                  transition: 'all 0.2s',
                }}>{copied ? '✓' : 'copy'}</button>
              </div>
            </div>
          )}

          {/* Sign out */}
          {user && (
            <button onClick={() => fbAuth.signOut()} style={{
              background: 'none', border: 'none',
              fontFamily: 'var(--pen)', fontSize: 11,
              color: 'var(--ink-fade)', cursor: 'pointer',
              textAlign: 'left', padding: '4px 0 0', opacity: 0.6,
            }}>Sign out</button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Right rail (desktop ≥768px) ─────────────────────────────────────────

function RightRail({ stats }) {
  return (
    <div style={{
      width: 280, flexShrink: 0,
      padding: '28px 20px',
      display: 'flex', flexDirection: 'column', gap: 20,
    }}>
      {/* This week at a glance */}
      <div style={{
        border: '1.5px solid var(--rule-soft)',
        borderRadius: 0,
        padding: '14px 16px',
        background: 'rgba(255,255,255,0.45)',
      }}>
        <div style={{ fontFamily: 'var(--sans)', fontWeight: 700, fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--accent)', marginBottom: 12 }}>
          This week, at a glance
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[
            { label: 'Meals planned', value: stats ? `${stats.filled}/${stats.total}` : '—' },
            { label: 'Grocery items', value: stats ? (stats.ingredients || '—') : '—' },
            { label: 'Eating out', value: stats ? (stats.eatOut || '0') : '—' },
          ].map(row => (
            <div key={row.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontFamily: 'var(--pen)', fontSize: 13, color: 'var(--ink-soft)' }}>{row.label}</span>
              <span style={{ fontFamily: 'var(--mono)', fontSize: 13, color: 'var(--ink)' }}>{row.value}</span>
            </div>
          ))}
        </div>
      </div>

      {/* The suite blurb */}
      <div style={{
        border: '1.5px dashed var(--rule-soft)',
        borderRadius: 0,
        padding: '14px 16px',
        background: 'transparent',
      }}>
        <div style={{ fontFamily: 'var(--sans)', fontWeight: 700, fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--accent)', marginBottom: 8 }}>
          The Suite
        </div>
        <div style={{ fontFamily: 'var(--pen)', fontSize: 13, color: 'var(--ink-soft)', lineHeight: 1.5 }}>
          Four products. One household. Everything is shared by default — the same plan, together.
        </div>
      </div>
    </div>
  );
}

// ─── Settings view ───────────────────────────────────────────────────────

function SettingsView({ user, household }) {
  const [copied, setCopied] = React.useState(false);
  const { setHousehold } = useAuth();

  function chooseAccent(id) {
    applyAccent(id); // instant, platform-wide
    if (household && household.id) {
      setHousehold(h => ({ ...(h || {}), accentColor: id }));
      db.doc(`households/${household.id}`).set({ accentColor: id }, { merge: true }).catch(console.error);
    }
  }

  function copyCode() {
    if (!household?.inviteCode) return;
    navigator.clipboard.writeText(household.inviteCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  // ── Family members (powers Our Chores ownership) ──
  const [editColorFor, setEditColorFor] = React.useState(null);
  const familyMembers = getFamilyMembers(household);
  function persistFamily(updated) {
    setHousehold(h => ({ ...(h || {}), familyMembers: updated }));
    if (household && household.id) saveFamilyMembers(household.id, updated).catch(console.error);
  }
  function addFamilyMember() {
    const nm = (prompt('Family member name?') || '').trim();
    if (!nm) return;
    const used = new Set(familyMembers.map(m => m.colorId));
    const next = (FAMILY_COLORS.find(c => !used.has(c.id)) || FAMILY_COLORS[familyMembers.length % FAMILY_COLORS.length]).id;
    persistFamily([...familyMembers, { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name: nm, colorId: next, linkedUid: null }]);
  }
  function renameFamilyMember(id) {
    const nm = (prompt('New name?') || '').trim();
    if (nm) persistFamily(familyMembers.map(m => m.id === id ? { ...m, name: nm } : m));
  }
  const familyTextBtn = { background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'var(--sans)', fontWeight: 700, fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--ink-2)', padding: 0 };

  const memberProfiles = household?.memberProfiles || {};
  // Keep the uid alongside each profile — needed to grant/revoke admin.
  const memberEntries  = Object.entries(memberProfiles).map(([uid, p]) => ({ uid, ...p }));
  const memberList     = memberEntries;

  // ── Parent controls (admin role) ──
  // Unset adminUids = everyone's admin (pre-existing households, unaffected
  // until a parent opts in). Turning it on seeds with whoever flips the
  // switch so they can't lock themselves out.
  const adminsEnabled = Array.isArray(household?.adminUids) && household.adminUids.length > 0;
  function persistAdmins(next) {
    setHousehold(h => ({ ...(h || {}), adminUids: next }));
    if (household && household.id) saveAdminUids(household.id, next).catch(console.error);
  }
  function toggleParentControls() {
    persistAdmins(adminsEnabled ? [] : (user && user.uid ? [user.uid] : []));
  }
  function toggleMemberAdmin(uid) {
    const current = household?.adminUids || [];
    persistAdmins(current.includes(uid) ? current.filter(x => x !== uid) : [...current, uid]);
  }

  const card = {
    border: '1.5px solid var(--rule-soft)',
    borderRadius: 0,
    background: 'rgba(255,255,255,0.55)',
    overflow: 'hidden',
  };
  const cardHeader = {
    padding: '10px 16px',
    borderBottom: '1.5px solid var(--rule-soft)',
    background: 'rgba(255,255,255,0.3)',
    fontFamily: 'var(--mono)', fontSize: 9,
    letterSpacing: '0.14em', textTransform: 'uppercase',
    color: 'var(--ink-fade)',
  };

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '24px 18px', display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* Page heading */}
      <div>
        <div style={{ fontFamily: 'var(--sans)', fontWeight: 700, fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--accent)', marginBottom: 5 }}>
          Settings
        </div>
        <div style={{ fontFamily: 'var(--hand)', fontWeight: 700, fontSize: 28, color: 'var(--ink)', lineHeight: 1.1 }}>
          {household?.name || 'Our Household'}
        </div>
      </div>

      {/* ── Family code ── */}
      <div style={card}>
        <div style={cardHeader}>Family Code</div>
        <div style={{ padding: '16px 18px' }}>
          <div style={{ fontFamily: 'var(--pen)', fontSize: 13, color: 'var(--ink-soft)', marginBottom: 14, lineHeight: 1.5 }}>
            Share this code with anyone who needs to join your household. They'll enter it on the sign-in screen.
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{
              fontFamily: '"JetBrains Mono", monospace',
              fontSize: 30, fontWeight: 600,
              color: 'var(--terracotta)',
              letterSpacing: '0.22em',
              flex: 1,
            }}>
              {household?.inviteCode || '——————'}
            </span>
            <button
              onClick={copyCode}
              style={{
                background: copied ? 'var(--olive)' : 'var(--terracotta)',
                color: '#fff', border: 'none',
                borderRadius: 0,
                padding: '9px 18px',
                fontFamily: 'var(--pen)', fontSize: 13,
                cursor: 'pointer',
                transition: 'background 0.2s',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >{copied ? '✓ Copied!' : 'Copy code'}</button>
          </div>
        </div>
      </div>

      {/* ── Accent color ── */}
      <div style={card}>
        <div style={cardHeader}>Accent color</div>
        <div style={{ padding: '16px 18px' }}>
          <div style={{ fontFamily: 'var(--sans)', fontSize: 13, color: 'var(--ink-soft)', marginBottom: 14, lineHeight: 1.5 }}>
            Sets the accent across the whole suite — for both of you.
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            {(ACCENT_PRESETS || []).map(p => {
              const active = (household?.accentColor || 'red') === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => chooseAccent(p.id)}
                  title={p.label}
                  aria-label={p.label}
                  style={{
                    width: 40, height: 40, padding: 0, borderRadius: 0,
                    background: p.accent,
                    border: active ? '3px solid var(--navy)' : '1px solid var(--rule)',
                    cursor: 'pointer',
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Family (chore ownership) ── */}
      <div style={card}>
        <div style={cardHeader}>Family</div>
        <div style={{ padding: '4px 0' }}>
          <div style={{ padding: '6px 16px 10px', fontFamily: 'var(--sans)', fontSize: 12, color: 'var(--ink-2)', lineHeight: 1.5 }}>
            Everyone who shares the work — including kids without their own login. Each gets a color used in Our Chores.
          </div>
          {familyMembers.map(m => (
            <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderTop: '1px dotted var(--rule)' }}>
              <button onClick={() => setEditColorFor(editColorFor === m.id ? null : m.id)} title="Change color"
                style={{ width: 22, height: 22, background: familyColorById(m.colorId), border: '1px solid var(--rule)', borderRadius: 0, cursor: 'pointer', flexShrink: 0 }} />
              <span style={{ flex: 1, fontFamily: 'var(--sans)', fontSize: 14, color: 'var(--navy)' }}>{m.name}</span>
              <button onClick={() => renameFamilyMember(m.id)} style={familyTextBtn}>Rename</button>
              <button onClick={() => persistFamily(familyMembers.filter(x => x.id !== m.id))} style={{ ...familyTextBtn, color: 'var(--ink-fade)' }}>Remove</button>
            </div>
          ))}
          {editColorFor && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: '10px 16px', borderTop: '1px dotted var(--rule)' }}>
              {FAMILY_COLORS.map(c => (
                <button key={c.id} title={c.label}
                  onClick={() => { persistFamily(familyMembers.map(m => m.id === editColorFor ? { ...m, colorId: c.id } : m)); setEditColorFor(null); }}
                  style={{ width: 26, height: 26, background: c.color, border: '1px solid var(--rule)', borderRadius: 0, cursor: 'pointer' }} />
              ))}
            </div>
          )}
          <div style={{ padding: '12px 16px', borderTop: '1px dotted var(--rule)' }}>
            <button onClick={addFamilyMember} style={{ ...familyTextBtn, color: 'var(--accent)' }}>＋ Add family member</button>
          </div>
        </div>
      </div>

      {/* ── Members / Parent controls ── */}
      <div style={card}>
        <div style={cardHeader}>Members</div>
        <div style={{ padding: '12px 16px', borderBottom: '1px dotted var(--rule-soft)' }}>
          <button onClick={toggleParentControls} style={{
            padding: '9px 16px', borderRadius: 0, cursor: 'pointer',
            border: `1px solid ${adminsEnabled ? 'var(--accent)' : 'var(--navy)'}`,
            background: adminsEnabled ? 'color-mix(in oklch, var(--accent) 10%, transparent)' : 'var(--navy)',
            fontFamily: 'var(--sans)', fontWeight: 700, fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase',
            color: adminsEnabled ? 'var(--navy)' : 'var(--paper)',
          }}>{adminsEnabled ? '✓ Parent controls on' : 'Turn on parent controls'}</button>
          <div style={{ fontFamily: 'var(--sans)', fontSize: 11, color: 'var(--ink-fade)', marginTop: 8, lineHeight: 1.4 }}>
            {adminsEnabled
              ? 'Chore setup, point awards, promos, and the reward menu are parent-only. Mark who below.'
              : 'Off by default — everyone has full access. Turn on to restrict chore setup, awards, promos, and the reward menu to parents.'}
          </div>
        </div>
        {memberList.length > 0 ? memberList.map((m, i) => {
          const isAdmin = (household?.adminUids || []).includes(m.uid);
          return (
            <div key={m.uid || i} style={{
              display: 'flex', alignItems: 'center', gap: 12,
              padding: '12px 16px',
              borderBottom: i < memberList.length - 1 ? '1px dotted var(--rule-soft)' : 'none',
            }}>
              <div style={{
                width: 34, height: 34, borderRadius: '50%',
                border: '1.5px solid var(--rule-soft)',
                background: 'rgba(138,111,78,0.1)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontFamily: 'var(--hand)', fontSize: 15, fontWeight: 700,
                color: 'var(--brown)', flexShrink: 0,
              }}>
                {(m.displayName || m.email || '?')[0].toUpperCase()}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--pen)', fontSize: 14, color: 'var(--ink)', lineHeight: 1.2 }}>
                  {m.displayName || m.email || 'Unknown'}
                </div>
                {m.email && m.displayName && (
                  <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-fade)', marginTop: 1 }}>
                    {m.email}
                  </div>
                )}
              </div>
              {adminsEnabled && (
                <button onClick={() => toggleMemberAdmin(m.uid)} style={{
                  padding: '5px 11px', borderRadius: 0, cursor: 'pointer', flexShrink: 0,
                  border: `1px solid ${isAdmin ? 'var(--accent)' : 'var(--rule)'}`,
                  background: isAdmin ? 'color-mix(in oklch, var(--accent) 12%, transparent)' : 'var(--card)',
                  fontFamily: 'var(--sans)', fontWeight: 700, fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.06em',
                  color: isAdmin ? 'var(--navy)' : 'var(--ink-2)',
                }}>{isAdmin ? '✓ Parent' : 'Make parent'}</button>
              )}
            </div>
          );
        }) : (
          <div style={{ padding: '16px', fontFamily: 'var(--pen)', fontSize: 13, color: 'var(--ink-fade)', fontStyle: 'italic' }}>
            No member profiles found
          </div>
        )}
      </div>

      {/* ── Account / sign out ── */}
      <div style={card}>
        <div style={cardHeader}>Account</div>
        <div style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12, borderBottom: '1px dotted var(--rule-soft)' }}>
          <div style={{
            width: 38, height: 38, borderRadius: '50%',
            border: '1.5px solid var(--rule-soft)',
            background: 'rgba(138,111,78,0.1)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontFamily: 'var(--hand)', fontSize: 17, fontWeight: 700,
            color: 'var(--brown)', flexShrink: 0,
          }}>
            {(user?.displayName || user?.email || '?')[0].toUpperCase()}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--pen)', fontSize: 14, color: 'var(--ink)', lineHeight: 1.2 }}>
              {user?.displayName || 'You'}
            </div>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-fade)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.email}
            </div>
          </div>
        </div>
        <div style={{ padding: '14px 16px' }}>
          <button
            onClick={() => fbAuth.signOut()}
            style={{
              width: '100%', padding: '10px 14px',
              border: '1.5px solid var(--rule-soft)',
              borderRadius: 0,
              background: 'none',
              fontFamily: 'var(--pen)', fontSize: 14,
              color: 'var(--ink-soft)',
              cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--terracotta)'; e.currentTarget.style.color = 'var(--terracotta)'; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--rule-soft)'; e.currentTarget.style.color = 'var(--ink-soft)'; }}
          >
            <span style={{ fontSize: 15 }}>→</span> Sign out
          </button>
        </div>
      </div>

      {/* bottom breathing room above sticky tab bar */}
      <div style={{ height: 8 }} />
    </div>
  );
}

// ─── Center column content ────────────────────────────────────────────────

function CenterColumn({ stats, user, household }) {
  const exploring = useExploringStatus(household);
  const [comingSoon, setComingSoon] = React.useState(null);
  const [activeTab,  setActiveTab]  = React.useState('home');

  function handleCardClick(product) {
    if (product.live && product.href) {
      window.location.href = product.href;
    } else {
      setComingSoon(product.name);
      setTimeout(() => setComingSoon(null), 2200);
    }
  }

  const pillsData = React.useMemo(() => {
    const pills = [];
    if (stats && stats.total > stats.filled) {
      pills.push({ icon: '🍲', label: `${stats.total - stats.filled} meals to plan`, color: 'var(--brown)', border: '#4a3a25', textColor: '#fdf9f0' });
    } else if (stats && stats.filled > 0) {
      pills.push({ icon: '✓', label: 'Meals all set', color: 'var(--olive)', border: '#3e4823', textColor: '#f7f5e6' });
    }
    pills.push({ icon: '🚗', label: 'Plan an adventure', color: 'rgba(168,117,77,0.15)', border: 'var(--terracotta)', textColor: 'var(--ink)' });
    pills.push({ icon: '🏠', label: 'Home project', color: 'rgba(107,122,74,0.12)', border: 'var(--olive)', textColor: 'var(--ink)' });
    return pills;
  }, [stats]);

  return (
    <div data-testid="hub-center" style={{
      flex: 1,
      maxWidth: 420,
      width: '100%',
      margin: '0 auto',
      display: 'flex',
      flexDirection: 'column',
      minHeight: '100vh',
      position: 'relative',
    }}>

      {/* ── Home view ── */}
      {activeTab === 'home' && <>
        {/* Header area */}
        <div style={{ padding: '16px 18px 0', position: 'relative', overflow: 'hidden' }}>
          <ClockWatermark />
          <OursMark size="md" />

          <div style={{ height: 24 }} />

          <div style={{
            fontFamily: 'var(--sans)', fontWeight: 700, fontSize: 11,
            letterSpacing: '0.2em', textTransform: 'uppercase',
            color: 'var(--accent)', marginBottom: 10,
          }}>
            {greeting()}{user ? `, ${user.displayName?.split(' ')[0] || ''}` : ''}
          </div>

          <h1 style={{
            fontFamily: 'var(--sans)',
            fontWeight: 900,
            fontSize: 'clamp(34px, 9vw, 46px)',
            color: 'var(--navy)',
            margin: 0,
            lineHeight: 0.94,
            letterSpacing: '-0.025em',
            textTransform: 'uppercase',
          }}>
            What are we planning<span style={{ color: 'var(--accent)' }}>?</span>
          </h1>
        </div>

        {/* Product cards */}
        <div style={{ padding: '20px 18px', display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
          {/* Mobile: invite code banner if solo household */}
          {household?.inviteCode && (household?.memberUids || []).length < 2 && (
            <InviteCodeBanner household={household} />
          )}
          {PRODUCTS.map((p, i) => (
            <ProductCard
              key={p.id}
              product={p}
              index={i}
              stats={p.id === 'pantry' ? stats : null}
              exploring={p.id === 'exploring' ? exploring : null}
              onClick={() => handleCardClick(p)}
            />
          ))}

          {/* Wavy divider */}
          <div style={{ margin: '8px 0' }}>
            <div className="divider-wavy" style={{ opacity: 0.4 }} />
          </div>

          {/* This week, between us */}
          <div>
            <div style={{
              fontFamily: 'var(--sans)', fontWeight: 700, fontSize: 11,
              letterSpacing: '0.2em', textTransform: 'uppercase',
              color: 'var(--accent)', marginBottom: 12,
            }}>
              This week, between us
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {pillsData.map((pill, i) => (
                <SummaryPill key={i} {...pill} />
              ))}
            </div>
          </div>
        </div>
      </>}

      {/* ── Settings view ── */}
      {activeTab === 'settings' && (
        <SettingsView user={user} household={household} />
      )}

      {/* Coming soon toast (home only) */}
      {comingSoon && activeTab === 'home' && (
        <div style={{
          position: 'fixed', bottom: 90, left: '50%', transform: 'translateX(-50%)',
          background: 'var(--navy)', color: 'var(--paper)',
          fontFamily: 'var(--sans)', fontWeight: 700, fontSize: 12,
          letterSpacing: '0.1em', textTransform: 'uppercase',
          padding: '12px 22px',
          borderRadius: 0,
          boxShadow: 'none',
          zIndex: 100,
          whiteSpace: 'nowrap',
        }}>
          {comingSoon} — coming soon
        </div>
      )}

      {/* Bottom tabbar */}
      <BottomTabBar active={activeTab} onTabChange={setActiveTab} />
    </div>
  );
}

// ─── DeskShell ────────────────────────────────────────────────────────────

function DeskShell({ children, stats, user, household }) {
  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--paper-2)' }}>
      {/* Left rail — ≥1024px */}
      <div className="left-rail">
        <LeftRail activeProduct="hub" household={household} user={user} />
      </div>

      {/* Center column */}
      <div style={{
        flex: 1,
        display: 'flex',
        justifyContent: 'center',
        borderLeft: 'var(--rail-border-left)',
        borderRight: 'var(--rail-border-right)',
        background: 'var(--paper)',
        minHeight: '100vh',
      }}>
        {children}
      </div>

      {/* Right rail — ≥768px */}
      <div className="right-rail">
        <RightRail stats={stats} />
      </div>
    </div>
  );
}

// ─── App root ─────────────────────────────────────────────────────────────

function HubApp() {
  const { user, household } = useAuth();
  const stats = React.useMemo(() => readPantryStats(), []);

  return (
    <DeskShell stats={stats} user={user} household={household}>
      <CenterColumn stats={stats} user={user} household={household} />
    </DeskShell>
  );
}

function RootApp() {
  return (
    <AuthProvider>
      <HubApp />
    </AuthProvider>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<RootApp />);
