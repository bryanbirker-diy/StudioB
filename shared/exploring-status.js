// exploring-status.js — trip stage and spotlight helpers shared by Our Exploring,
// the hub and Our Pantry, so the three can never disagree about a trip
// (EXPL-HUB-001, EXPL-MEM-002, EXPL-XMOD-001). Plain JS, no React, no Firebase.
// Dates are 'YYYY-MM-DD' strings read as local calendar days, never UTC.

(function () {
  var STAGES = ['dreaming', 'planning', 'booked', 'prepping', 'away', 'done'];
  var LABELS = {
    dreaming: 'Dreaming', planning: 'Planning', booked: 'Booked',
    prepping: 'Getting ready', away: 'Away', done: 'Home again',
  };
  var CALENDAR_STAGES = ['booked', 'prepping', 'away', 'done'];
  var PREP_DAYS = 14; // Getting ready starts this many days before the start date
  var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  var TRIPS_KEY = 'ex_trips';
  var META_KEY = 'ex_meta';

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return isoOf(new Date()); }
  function parts(iso) { var p = String(iso).split('-').map(Number); return { y: p[0], m: p[1], d: p[2] }; }
  // Whole days from a to b (b - a), immune to daylight-saving shifts.
  function daysBetween(a, b) {
    var x = parts(a), y = parts(b);
    return Math.round((Date.UTC(y.y, y.m - 1, y.d) - Date.UTC(x.y, x.m - 1, x.d)) / 86400000);
  }
  function addDays(iso, n) {
    var p = parts(iso);
    return isoOf(new Date(p.y, p.m - 1, p.d + n));
  }
  function fmtDay(iso) { if (!iso) return ''; var p = parts(iso); return MONTHS[p.m - 1] + ' ' + p.d; }
  function fmtShort(iso) { if (!iso) return ''; var p = parts(iso); return MONTHS[p.m - 1].slice(0, 3) + ' ' + p.d; }

  function stageLabel(id) { return LABELS[id] || LABELS.dreaming; }
  function tripLength(t) { var n = Number(t && t.duration); return n >= 1 ? Math.round(n) : 1; }
  function tripEnd(t) { return t && t.startDate ? addDays(t.startDate, tripLength(t) - 1) : ''; }

  // The stage the calendar says a Booked-or-later trip is in today
  // (EXPL-SPOT-003). Dreaming and Planning are never moved by the calendar.
  function calendarStage(t, now) {
    var status = (t && t.status) || 'dreaming';
    if (CALENDAR_STAGES.indexOf(status) < 0 || !t.startDate) return status;
    now = now || today();
    if (daysBetween(tripEnd(t), now) > 0) return 'done';
    if (daysBetween(t.startDate, now) >= 0) return 'away';
    if (daysBetween(now, t.startDate) <= PREP_DAYS) return 'prepping';
    return 'booked';
  }
  // What a trip shows as right now: the calendar stage for trips that are
  // Booked, Getting ready or Away; the stored status otherwise. Done stays
  // Home again whatever its dates say (old records keep their status).
  function effectiveStage(t, now) {
    var status = (t && t.status) || 'dreaming';
    if (status === 'done') return 'done';
    return calendarStage(t, now);
  }

  function spotlightOf(trips, meta, now) {
    var id = meta && meta.spotlightTripId;
    if (!id) return null;
    for (var i = 0; i < trips.length; i++) {
      if (trips[i].id === id) return effectiveStage(trips[i], now) === 'done' ? null : trips[i];
    }
    return null;
  }
  // The trip whose welcome-home card is showing: either recorded as finished,
  // or the spotlight trip whose last day has passed before anyone has opened
  // Our Exploring to move it (the hub sees that first).
  function finishedOf(trips, meta, now) {
    if (spotlightOf(trips, meta, now)) return null;
    var ids = [meta && meta.finishedTripId, meta && meta.spotlightTripId];
    for (var k = 0; k < ids.length; k++) {
      for (var i = 0; ids[k] && i < trips.length; i++) {
        if (trips[i].id === ids[k] && effectiveStage(trips[i], now) === 'done') return trips[i];
      }
    }
    return null;
  }

  function countdownLabel(t, now) {
    if (!t || !t.startDate) return '';
    var n = daysBetween(now || today(), t.startDate);
    if (n <= 0) return '';
    return n === 1 ? 'Tomorrow!' : n + ' days to go';
  }
  function dayOfTrip(t, now) { return daysBetween(t.startDate, now || today()) + 1; }

  // The hub's Our Exploring line (EXPL-HUB-001).
  function hubLine(trips, meta, now) {
    now = now || today();
    var s = spotlightOf(trips, meta, now);
    if (s) {
      var stage = effectiveStage(s, now);
      if (stage === 'away') return s.name + ' · Day ' + dayOfTrip(s, now) + ' of ' + tripLength(s);
      if (s.startDate) {
        var n = daysBetween(now, s.startDate);
        return n === 1 ? s.name + ' tomorrow' : s.name + ' in ' + n + ' days';
      }
      return s.targetDate ? s.name + ' · by ' + fmtDay(s.targetDate) : s.name;
    }
    var f = finishedOf(trips, meta, now);
    if (f) return 'Welcome home from ' + f.name;
    return 'Where to next?';
  }

  // 'A year ago today' (EXPL-MEM-002): a Home again trip whose dates, in an
  // earlier year, cover today's month and day.
  function onThisDay(trips, now) {
    now = now || today();
    var t0 = parts(now);
    for (var i = 0; i < trips.length; i++) {
      var t = trips[i];
      if (effectiveStage(t, now) !== 'done' || !t.startDate) continue;
      for (var k = 0; k < tripLength(t); k++) {
        var d = parts(addDays(t.startDate, k));
        if (d.m === t0.m && d.d === t0.d && d.y < t0.y) {
          var moments = (t.moments || []).filter(function (m) { return m && m.text; });
          return { trip: t, years: t0.y - d.y, moment: moments.length ? moments[0] : null };
        }
      }
    }
    return null;
  }
  function yearsAgoLabel(n) { return n === 1 ? 'A year ago today' : n + ' years ago today'; }

  // Days of a Booked-or-later trip inside [from, to] (EXPL-XMOD-001).
  function tripsOverlapping(trips, from, to, now) {
    var out = [];
    (trips || []).forEach(function (t) {
      var st = effectiveStage(t, now);
      if (['booked', 'prepping', 'away'].indexOf(st) < 0 || !t.startDate) return;
      var days = [];
      for (var k = 0; k < tripLength(t); k++) {
        var d = addDays(t.startDate, k);
        if (daysBetween(from, d) >= 0 && daysBetween(d, to) >= 0) days.push(d);
      }
      if (days.length) out.push({ trip: t, days: days });
    });
    return out;
  }
  function rangeLabel(days) {
    if (!days.length) return '';
    var a = parts(days[0]), b = parts(days[days.length - 1]);
    if (days.length === 1) return fmtShort(days[0]);
    if (a.m === b.m && a.y === b.y) return fmtShort(days[0]) + ' to ' + b.d;
    return fmtShort(days[0]) + ' to ' + fmtShort(days[days.length - 1]);
  }

  function readCache() {
    var trips = [], meta = {};
    try { trips = JSON.parse(localStorage.getItem(TRIPS_KEY) || '[]') || []; } catch (e) {}
    try { meta = JSON.parse(localStorage.getItem(META_KEY) || '{}') || {}; } catch (e) {}
    return { trips: Array.isArray(trips) ? trips : [], meta: meta };
  }

  window.OursTrips = {
    STAGES: STAGES, LABELS: LABELS, PREP_DAYS: PREP_DAYS, TRIPS_KEY: TRIPS_KEY, META_KEY: META_KEY,
    today: today, daysBetween: daysBetween, addDays: addDays, fmtDay: fmtDay, fmtShort: fmtShort,
    stageLabel: stageLabel, tripLength: tripLength, tripEnd: tripEnd,
    calendarStage: calendarStage, effectiveStage: effectiveStage,
    spotlightOf: spotlightOf, finishedOf: finishedOf, countdownLabel: countdownLabel, dayOfTrip: dayOfTrip,
    hubLine: hubLine, onThisDay: onThisDay, yearsAgoLabel: yearsAgoLabel,
    tripsOverlapping: tripsOverlapping, rangeLabel: rangeLabel, readCache: readCache,
  };
})();
