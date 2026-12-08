// store.js — Our Home  ·  Firestore-backed
// Falls back to localStorage if householdId isn't set yet.

const HOME_KEY = 'hm_projects';

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function projectsRef(householdId) {
  return db.collection(`households/${householdId}/homeProjects`);
}

// ─── Local cache ───────────────────────────────────────────────────────────

function loadProjectsLocal() {
  try { return JSON.parse(localStorage.getItem(HOME_KEY) || '[]'); }
  catch { return []; }
}
function saveProjectsLocal(projects) {
  localStorage.setItem(HOME_KEY, JSON.stringify(projects));
}

// ─── Firestore CRUD ────────────────────────────────────────────────────────

function subscribeProjects(householdId, onUpdate) {
  if (!householdId) return () => {};
  return projectsRef(householdId)
    .orderBy('createdAt', 'asc')
    .onSnapshot(
      snap => {
        const projects = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        saveProjectsLocal(projects);
        onUpdate(projects);
      },
      err => console.error('homeProjects snapshot error:', err)
    );
}

async function addProject(householdId, data) {
  const id = generateId();
  const project = {
    ...data,
    id,
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
  };
  if (householdId) {
    await projectsRef(householdId).doc(id).set(project);
  }
  return project;
}

async function updateProject(householdId, projectId, changes) {
  const update = {
    ...changes,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
  };
  if (householdId) {
    await projectsRef(householdId).doc(projectId).update(update);
  }
  return update;
}

async function deleteProject(householdId, projectId) {
  if (householdId) {
    await projectsRef(householdId).doc(projectId).delete();
  }
}

// ─── Household focus ───────────────────────────────────────────────────────
// One focus project per household. The pointer lives in a single doc so it can
// never name two projects; each project's own record keeps its focus periods,
// stage history, quotes and tasks (see app.jsx).

const HOME_META_KEY = 'hm_meta';

function homeMetaRef(householdId) {
  return db.doc(`households/${householdId}/meta/home`);
}

function normalizeHomeMeta(m) {
  return {
    focusProjectId:    (m && m.focusProjectId)    || null,
    finishedProjectId: (m && m.finishedProjectId) || null,
  };
}

function loadHomeMetaLocal() {
  try { return normalizeHomeMeta(JSON.parse(localStorage.getItem(HOME_META_KEY) || '{}')); }
  catch { return normalizeHomeMeta(null); }
}

function subscribeHomeMeta(householdId, onUpdate) {
  if (!householdId) return () => {};
  return homeMetaRef(householdId).onSnapshot(
    snap => {
      const meta = normalizeHomeMeta(snap.exists ? snap.data() : null);
      localStorage.setItem(HOME_META_KEY, JSON.stringify(meta));
      onUpdate(meta);
    },
    err => console.error('home meta snapshot error:', err)
  );
}

// Writes the focus pointer and every project it touches in one batch, so a
// swap can't leave the old project's period open or two projects in focus.
// `patches` is { projectId: changes }; `meta` is the pointer fields to merge.
async function saveFocusChange(householdId, patches, meta) {
  if (!householdId) return;
  const ts = firebase.firestore.FieldValue.serverTimestamp();
  const batch = db.batch();
  Object.keys(patches || {}).forEach(id => {
    batch.update(projectsRef(householdId).doc(id), { ...patches[id], updatedAt: ts });
  });
  batch.set(homeMetaRef(householdId), { ...meta, updatedAt: ts }, { merge: true });
  await batch.commit();
}
