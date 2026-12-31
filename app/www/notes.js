/**
 * PDRNotes — "Note for autopilot" store (matches Wellness wl.notes.v1 convention)
 * Lets Braeden direct Claude & Gemini autopilot runs right from his phone or PC.
 */
(function (root) {
  const KEY = 'pdr.notes.v1';

  function load() {
    try {
      const raw = root.localStorage.getItem(KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function save(notes) {
    try {
      root.localStorage.setItem(KEY, JSON.stringify(notes));
    } catch {
      // ignore storage quota errors
    }
  }

  function add(text, screen = 'watchlist') {
    const clean = String(text || '').trim();
    if (!clean) return null;
    const notes = load();
    const note = {
      id: 'n_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      text: clean.slice(0, 2000),
      screen,
      createdAt: new Date().toISOString(),
      synced: false,
      handled: false,
      reply: '',
      replySeen: true
    };
    notes.unshift(note);
    save(notes.slice(0, 200));
    return note;
  }

  function update(id, newText) {
    const clean = String(newText || '').trim();
    if (!clean) return null;
    let updated = null;
    const notes = load().map((n) => {
      if (n.id !== id) return n;
      updated = {
        ...n,
        text: clean.slice(0, 2000),
        editedAt: new Date().toISOString(),
        synced: false
      };
      return updated;
    });
    save(notes);
    return updated;
  }

  function remove(id) {
    const notes = load().filter((n) => n.id !== id);
    save(notes);
    return notes;
  }

  function markSynced(ids = []) {
    const set = new Set(ids);
    const notes = load().map((n) => (set.has(n.id) ? { ...n, synced: true } : n));
    save(notes);
    return notes;
  }

  function mergeReplies(remoteReplies = []) {
    if (!Array.isArray(remoteReplies) || !remoteReplies.length) return load();
    const byId = new Map(remoteReplies.map((r) => [r.id, r]));
    const notes = load().map((n) => {
      const r = byId.get(n.id);
      if (!r) return n;
      const gotNewReply = Boolean(r.reply && r.reply !== n.reply);
      return {
        ...n,
        synced: true,
        handled: Boolean(r.handled || n.handled),
        reply: r.reply || n.reply,
        replySeen: gotNewReply ? false : n.replySeen
      };
    });
    save(notes);
    return notes;
  }

  function markRepliesSeen() {
    const notes = load().map((n) => ({ ...n, replySeen: true }));
    save(notes);
    return notes;
  }

  function unseenReplyCount() {
    return load().filter((n) => n.reply && !n.replySeen).length;
  }

  function unsynced() {
    return load().filter((n) => !n.synced);
  }

  const api = { KEY, load, save, add, update, remove, markSynced, mergeReplies, markRepliesSeen, unseenReplyCount, unsynced };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PDRNotes = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
