// SIMULATED BACKEND — a stand-in for Firebase used by the tests in this folder.
//
// What it is: an in-browser imitation of the slice of the Firebase compat SDK
// the app calls (Firestore documents, collections, live subscriptions, write
// batches, server timestamps; a minimal Auth object). Tests seed it with
// controlled data and read back exactly what the app wrote — the same idea as
// driving an API with fixed payloads.
//
// What it is NOT: Firestore. Nothing here proves security rules, real network
// latency, offline queueing, indexes, quota or the real SDK's behaviour. A
// test that passes here shows the app's own logic is right given a backend
// that behaves as this file assumes. Every test using it is labelled
// "simulated" in its title and in the requirements document for that reason.
//
// Migration path: tests only touch the three helpers exported at the bottom
// (useSimulatedBackend, readBackend, setBackendFailing). Moving to the
// Firebase emulator means re-implementing those three against the emulator's
// REST API; the specs themselves should not need to change.
//
// How it is wired in: no production file changes. Playwright intercepts the
// CDN Firebase scripts (served empty) and `firebase-config.js` (served as the
// script below), so the app boots against the imitation. The service worker
// is blocked for this project so it cannot serve the real files from cache.

const STORE_KEY = '__sim_fs';
const FAIL_KEY = '__sim_fs_fail';

/* eslint-disable */
// Runs IN THE PAGE in place of firebase-config.js. Must be self-contained.
function simulatedFirebase(STORE_KEY, FAIL_KEY) {
  function Timestamp(ms) {
    this.seconds = Math.floor(ms / 1000);
    this.nanoseconds = (ms % 1000) * 1e6;
  }
  Timestamp.prototype.toMillis = function () { return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6); };
  Timestamp.prototype.toDate = function () { return new Date(this.toMillis()); };
  Timestamp.now = function () { return new Timestamp(Date.now()); };
  Timestamp.fromMillis = function (ms) { return new Timestamp(ms); };

  var SENTINEL = '__sim_sentinel';
  var FieldValue = {
    serverTimestamp: function () { var o = {}; o[SENTINEL] = 'ts'; return o; },
    arrayUnion: function () { var o = {}; o[SENTINEL] = 'union'; o.items = [].slice.call(arguments); return o; },
    arrayRemove: function () { var o = {}; o[SENTINEL] = 'remove'; o.items = [].slice.call(arguments); return o; },
    delete: function () { var o = {}; o[SENTINEL] = 'delete'; return o; },
  };

  // ── Persistence: one JSON blob in localStorage so data survives the full
  //    page loads the app does between screens, and is shared between two
  //    pages of the same test (two "devices" in one household).
  function load() {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY) || '{}', function (k, v) {
        return v && typeof v === 'object' && typeof v.__ts === 'number' ? new Timestamp(v.__ts) : v;
      });
    } catch (e) { return {}; }
  }
  function save(docs) {
    localStorage.setItem(STORE_KEY, JSON.stringify(docs, function (k, v) {
      var raw = this[k];
      return raw instanceof Timestamp ? { __ts: raw.toMillis() } : v;
    }));
  }
  function clone(v) {
    if (v instanceof Timestamp) return new Timestamp(v.toMillis());
    if (Array.isArray(v)) return v.map(clone);
    if (v && typeof v === 'object') { var o = {}; for (var k in v) o[k] = clone(v[k]); return o; }
    return v;
  }
  function isPlain(v) { return v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Timestamp) && !v[SENTINEL]; }

  // Real Firestore rejects `undefined` field values — keep that, it catches bugs.
  function assertNoUndefined(v, path) {
    if (v === undefined) throw new Error('Simulated Firestore: unsupported field value undefined at "' + path + '" (real Firestore rejects this too)');
    if (Array.isArray(v)) v.forEach(function (x, i) { assertNoUndefined(x, path + '[' + i + ']'); });
    else if (isPlain(v)) for (var k in v) assertNoUndefined(v[k], path ? path + '.' + k : k);
  }

  // Resolve sentinels against the existing value at that field.
  function resolve(v, existing) {
    if (v && v[SENTINEL] === 'ts') return Timestamp.now();
    if (v && v[SENTINEL] === 'union') {
      var base = Array.isArray(existing) ? existing.slice() : [];
      v.items.forEach(function (it) { if (!base.some(function (b) { return JSON.stringify(b) === JSON.stringify(it); })) base.push(it); });
      return base;
    }
    if (v && v[SENTINEL] === 'remove') {
      return (Array.isArray(existing) ? existing : []).filter(function (b) { return !v.items.some(function (it) { return JSON.stringify(b) === JSON.stringify(it); }); });
    }
    if (Array.isArray(v)) return v.map(function (x) { return resolve(x); });
    if (isPlain(v)) { var o = {}; for (var k in v) { if (!(v[k] && v[k][SENTINEL] === 'delete')) o[k] = resolve(v[k], existing && existing[k]); } return o; }
    return v;
  }
  function mergeInto(target, patch) {
    for (var k in patch) {
      var pv = patch[k];
      if (pv && pv[SENTINEL] === 'delete') { delete target[k]; continue; }
      if (isPlain(pv) && isPlain(target[k])) mergeInto(target[k], pv);
      else target[k] = resolve(pv, target[k]);
    }
  }
  function setPath(target, dotted, value) {
    var parts = dotted.split('.'), cur = target;
    for (var i = 0; i < parts.length - 1; i++) {
      if (!isPlain(cur[parts[i]])) cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    var last = parts[parts.length - 1];
    if (value && value[SENTINEL] === 'delete') delete cur[last];
    else cur[last] = resolve(value, cur[last]);
  }

  function fail() {
    if (localStorage.getItem(FAIL_KEY) !== '1') return null;
    var e = new Error('Simulated Firestore: backend unavailable (failure injected by the test)');
    e.code = 'unavailable';
    return e;
  }

  // ── Core write ops (synchronous on the blob; callers wrap in promises)
  function applyWrite(docs, op) {
    var cur = docs[op.path];
    if (op.kind === 'delete') { delete docs[op.path]; return; }
    assertNoUndefined(op.data, '');
    if (op.kind === 'set') {
      if (op.merge && cur) mergeInto(cur, op.data);
      else docs[op.path] = resolve(op.data, undefined);
    } else if (op.kind === 'update') {
      if (!cur) { var e = new Error('Simulated Firestore: no document to update: ' + op.path); e.code = 'not-found'; throw e; }
      for (var k in op.data) setPath(cur, k, op.data[k]);
    }
  }
  function write(ops) {
    var f = fail();
    if (f) return Promise.reject(f);
    try {
      var docs = load();
      ops.forEach(function (op) { applyWrite(docs, op); });
      save(docs);
    } catch (e) { return Promise.reject(e); }
    notify();
    return Promise.resolve();
  }

  // ── Listeners
  var listeners = [];
  function notify() { listeners.slice().forEach(function (l) { setTimeout(l.fire, 0); }); }
  window.addEventListener('storage', function (e) { if (e.key === STORE_KEY || e.key === FAIL_KEY) notify(); });
  function listen(read, onNext, onError) {
    var last;
    var l = {
      fire: function () {
        if (listeners.indexOf(l) === -1) return;
        var f = fail();
        if (f) { if (onError) onError(f); return; }
        var snap = read();
        if (snap.__sig === last) return; // real Firestore only fires on change
        last = snap.__sig;
        onNext(snap);
      },
    };
    listeners.push(l);
    setTimeout(l.fire, 0);
    return function () { var i = listeners.indexOf(l); if (i !== -1) listeners.splice(i, 1); };
  }

  function lastSeg(p) { return p.slice(p.lastIndexOf('/') + 1); }
  function autoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 12); }
  function sortKey(v) { return v instanceof Timestamp ? v.toMillis() : v; }

  function docSnap(path, data) {
    var d = data === undefined ? undefined : clone(data);
    return {
      id: lastSeg(path), exists: d !== undefined, ref: doc(path),
      data: function () { return d === undefined ? undefined : clone(d); },
      get: function (f) { return d ? d[f] : undefined; },
      __sig: JSON.stringify(d === undefined ? null : d),
    };
  }
  function doc(path) {
    return {
      id: lastSeg(path), path: path,
      get: function () { var f = fail(); return f ? Promise.reject(f) : Promise.resolve(docSnap(path, load()[path])); },
      set: function (data, opts) { return write([{ kind: 'set', path: path, data: data, merge: !!(opts && opts.merge) }]); },
      update: function (data) { return write([{ kind: 'update', path: path, data: data }]); },
      delete: function () { return write([{ kind: 'delete', path: path }]); },
      onSnapshot: function (next, err) { return listen(function () { return docSnap(path, load()[path]); }, next, err); },
      collection: function (sub) { return collection(path + '/' + sub); },
    };
  }

  function query(colPath, filters, order, lim) {
    function run() {
      var docs = load(), prefix = colPath + '/', rows = [];
      for (var p in docs) {
        if (p.indexOf(prefix) !== 0 || p.slice(prefix.length).indexOf('/') !== -1) continue;
        var d = docs[p];
        if (!filters.every(function (f) { return d[f.field] === f.value; })) continue;
        // Real Firestore omits documents that lack the orderBy field.
        if (order && d[order.field] === undefined) continue;
        rows.push({ path: p, data: d });
      }
      if (order) rows.sort(function (a, b) {
        var x = sortKey(a.data[order.field]), y = sortKey(b.data[order.field]);
        return (x < y ? -1 : x > y ? 1 : 0) * (order.dir === 'desc' ? -1 : 1);
      });
      else rows.sort(function (a, b) { return a.path < b.path ? -1 : 1; });
      if (lim != null) rows = rows.slice(0, lim);
      var snaps = rows.map(function (r) { return docSnap(r.path, r.data); });
      return {
        docs: snaps, size: snaps.length, empty: snaps.length === 0,
        forEach: function (fn) { snaps.forEach(fn); },
        __sig: snaps.map(function (s) { return s.id + s.__sig; }).join('|'),
      };
    }
    return {
      where: function (field, op, value) {
        if (op !== '==') throw new Error('Simulated Firestore: only "==" filters are implemented (got ' + op + ')');
        return query(colPath, filters.concat([{ field: field, value: value }]), order, lim);
      },
      orderBy: function (field, dir) { return query(colPath, filters, { field: field, dir: dir || 'asc' }, lim); },
      limit: function (n) { return query(colPath, filters, order, n); },
      get: function () { var f = fail(); return f ? Promise.reject(f) : Promise.resolve(run()); },
      onSnapshot: function (next, err) { return listen(run, next, err); },
    };
  }
  function collection(path) {
    var q = query(path, [], null, null);
    q.id = lastSeg(path); q.path = path;
    q.doc = function (id) { return doc(path + '/' + (id || autoId())); };
    q.add = function (data) { var ref = q.doc(); return ref.set(data).then(function () { return ref; }); };
    return q;
  }

  var db = {
    collection: collection,
    doc: doc,
    batch: function () {
      var ops = [];
      var b = {
        set: function (ref, data, opts) { ops.push({ kind: 'set', path: ref.path, data: data, merge: !!(opts && opts.merge) }); return b; },
        update: function (ref, data) { ops.push({ kind: 'update', path: ref.path, data: data }); return b; },
        delete: function (ref) { ops.push({ kind: 'delete', path: ref.path }); return b; },
        commit: function () { return write(ops); },
      };
      return b;
    },
  };

  // ── Auth: signed out by default. Tests run under the app's own localhost
  //    `?dev=1` bypass, which never calls any of this.
  var authListeners = [];
  var fbAuth = {
    currentUser: null,
    onAuthStateChanged: function (cb) { authListeners.push(cb); setTimeout(function () { cb(fbAuth.currentUser); }, 0); return function () {}; },
    getRedirectResult: function () { return Promise.resolve({ user: null }); },
    signInWithPopup: function () { var e = new Error('Simulated Auth: sign-in is not simulated'); e.code = 'auth/operation-not-supported-in-this-environment'; return Promise.reject(e); },
    signOut: function () { fbAuth.currentUser = null; authListeners.forEach(function (cb) { cb(null); }); return Promise.resolve(); },
  };
  function GoogleAuthProvider() {}
  GoogleAuthProvider.prototype.setCustomParameters = function () {};
  GoogleAuthProvider.prototype.addScope = function () {};

  var firestoreFn = function () { return db; };
  firestoreFn.FieldValue = FieldValue;
  firestoreFn.Timestamp = Timestamp;
  var authFn = function () { return fbAuth; };
  authFn.GoogleAuthProvider = GoogleAuthProvider;

  window.firebase = { initializeApp: function () { return { name: '[SIMULATED]' }; }, firestore: firestoreFn, auth: authFn };
  window.db = db;
  window.fbAuth = fbAuth;
  window.fbApp = { name: '[SIMULATED]' };
  window.__SIMULATED_BACKEND__ = true;
  console.warn('ours: SIMULATED BACKEND active — not real Firestore');
}
/* eslint-enable */

// `var db` / `var fbAuth` at script top level so store.js's bare `db` resolves,
// exactly as the real firebase-config.js's top-level `const db` does.
const CONFIG_SCRIPT =
  `(${simulatedFirebase.toString()})(${JSON.stringify(STORE_KEY)}, ${JSON.stringify(FAIL_KEY)});\n` +
  'var db = window.db, fbAuth = window.fbAuth, fbApp = window.fbApp;\n';

/** A server timestamp for seed data: `at(Date.now() - 86400000)`. */
function at(ms) { return { __ts: ms }; }

/**
 * Route the page onto the simulated backend and optionally seed it.
 * `docs` maps a full document path to its fields, e.g.
 *   { 'households/dev-household/chores/c1': { name: 'Dishes', createdAt: at(Date.now()) } }
 * Call before the first navigation. Seeding happens once per browser context.
 */
async function useSimulatedBackend(page, docs = {}) {
  const context = page.context();
  await context.route('**/firebasejs/**', route =>
    route.fulfill({ contentType: 'application/javascript', body: '/* blocked: simulated backend in use */' }));
  await context.route('**/firebase-config.js', route =>
    route.fulfill({ contentType: 'application/javascript', body: CONFIG_SCRIPT }));
  await context.addInitScript(([key, seed]) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, seed);
  }, [STORE_KEY, JSON.stringify(docs)]);
}

/** Everything the app has written, as { path: fields }. Timestamps come back as { __ts: ms }. */
async function readBackend(page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) || '{}'), STORE_KEY);
}

/** The documents directly inside one collection, as an array of { id, ...fields }. */
async function readCollection(page, collectionPath) {
  const docs = await readBackend(page);
  const prefix = collectionPath + '/';
  return Object.entries(docs)
    .filter(([p]) => p.startsWith(prefix) && !p.slice(prefix.length).includes('/'))
    .map(([p, data]) => ({ id: p.slice(prefix.length), ...data }));
}

/** Make every read and write fail with code "unavailable" (true) or work again (false). */
async function setBackendFailing(page, failing) {
  await page.evaluate(([key, on]) => {
    if (on) localStorage.setItem(key, '1'); else localStorage.removeItem(key);
  }, [FAIL_KEY, failing]);
}

/** Fail the test if the page is somehow not on the simulated backend. */
async function assertSimulated(page) {
  const on = await page.evaluate(() => window.__SIMULATED_BACKEND__ === true);
  if (!on) throw new Error('Expected the simulated backend to be active, but the page loaded real Firebase.');
}

const HOUSEHOLD = 'households/dev-household'; // the household the ?dev=1 bypass signs into
const MEMBER = 'dev-user';                    // its one member, shown as "Dev Preview"

module.exports = { useSimulatedBackend, readBackend, readCollection, setBackendFailing, assertSimulated, at, HOUSEHOLD, MEMBER };
