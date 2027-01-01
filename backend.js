// Talks to Firebase: logins (Authentication) and shared data (Cloud Firestore).
window.DNB = (() => {
  const V = 'https://www.gstatic.com/firebasejs/10.12.2/', DOMAIN = '@staff.lords.local';
  let A, F, app, auth, fs, pending = null;
  const made = {};
  const init = (async () => {
    const [a, b, c] = await Promise.all(['app', 'auth', 'firestore'].map(n => import(V + 'firebase-' + n + '.js')));
    A = { ...a, ...b }; F = c;
    app = A.initializeApp(window.FIREBASE_CONFIG);
    auth = A.getAuth(app);
    fs = F.initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: window.DN ? F.persistentLocalCache({}) : F.memoryLocalCache() }); // a shared computer keeps no copy of the data
  })();
  const ref = p => F.doc(fs, p);
  const wrap = s => ({ id: s.id, exists: s.exists(), cached: s.metadata?.fromCache, data: () => s.data() });
  const mail = id => { id = id.trim().toLowerCase(); return id.includes('@') ? id : id + DOMAIN; };
  const online = () => { if (!navigator.onLine) throw Error('No internet. Connect and try again.'); };
  const doc = p => ({
    get: async () => wrap(await F.getDocFromServer(ref(p))),
    set: async d => { online(); await F.setDoc(ref(p), d); },
    update: async d => { online(); await F.setDoc(ref(p), d, { merge: true }); },
    // The phone may first answer "nothing saved" from its own memory. Firebase tells that the server agrees only with
    // includeMetadataChanges; without it an empty store stays on "Loading". Repeated identical answers are dropped.
    onSnapshot: (ok, bad) => { let last; return F.onSnapshot(ref(p), { includeMetadataChanges: true }, s => {
      const k = s.exists() ? JSON.stringify(s.data()) : 'none' + s.metadata.fromCache;
      if (k !== last) { last = k; ok(wrap(s)); }
    }, bad); }
  });
  const collection = (p, parts = []) => ({
    where: (...a) => collection(p, [...parts, F.where(...a)]),
    orderBy: (...a) => collection(p, [...parts, F.orderBy(...a)]),
    limit: n => collection(p, [...parts, F.limit(n)]),
    get: async () => (await F.getDocsFromServer(F.query(F.collection(fs, p), ...parts))).docs.map(s => ({ id: s.id, ...s.data() })),
    onSnapshot: (ok, bad) => F.onSnapshot(F.query(F.collection(fs, p), ...parts), s => ok({ docs: s.docs.map(wrap) }), bad)
  });
  // Changes many saved products together, 400 at a time.
  const batch = async list => { online(); for (let i = 0; i < list.length; i += 400) { const b = F.writeBatch(fs); list.slice(i, i + 400).forEach(([p, d]) => b.set(ref(p), d, { merge: true })); await b.commit(); } };
  // All reads and writes inside fn succeed together or not at all. If two people save at once, Firebase runs it again on the newest stock.
  const tx = fn => { online(); return F.runTransaction(fs, t => fn({
    get: async p => { const s = await t.get(ref(p)); return s.exists() ? { id: s.id, ...s.data() } : null; },
    set: (p, d) => t.set(ref(p), d),
    update: (p, d) => t.set(ref(p), d, { merge: true })
  })); };
  return {
    init, db: { doc, collection, tx, batch, inc: n => F.increment(n), newId: () => F.doc(F.collection(fs, 'moves')).id },
    uid: () => auth.currentUser?.uid,
    onAuth: cb => A.onAuthStateChanged(auth, async u => { const p = pending; if (p) try { await p; } catch { return; } cb(u); }),
    owner: async () => { const s = await F.getDoc(ref('owner/main')); return s.exists() ? s.data() : null; },
    login: (id, pw) => A.signInWithEmailAndPassword(auth, mail(id), pw),
    logout: () => A.signOut(auth),
    reset: e => A.sendPasswordResetEmail(auth, e.trim()),
    // First start only: the rules let this document be created once and never changed.
    claim(email, pw) {
      online();
      pending = (async () => {
        let c;
        try { c = await A.createUserWithEmailAndPassword(auth, email.trim(), pw); }
        catch (e) { if (e.code !== 'auth/email-already-in-use') throw e; c = await A.signInWithEmailAndPassword(auth, email.trim(), pw); }
        await F.setDoc(ref('owner/main'), { uid: c.user.uid });
      })();
      return pending.finally(() => { pending = null; });
    },
    // A second connection creates the manager's login, so the MD stays signed in.
    async addLogin(id, pw) {
      online(); if (made[id]) return made[id];
      const second = A.initializeApp(window.FIREBASE_CONFIG, 'maker-' + Date.now());
      try {
        const x = A.initializeAuth(second, { persistence: A.inMemoryPersistence });
        const c = await A.createUserWithEmailAndPassword(x, mail(id), pw);
        return made[id] = c.user.uid;
      } finally { A.deleteApp(second).catch(() => {}); }
    },
    async changePassword(old, now) {
      online(); const u = auth.currentUser;
      await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, old));
      await A.updatePassword(u, now);
    }
  };
})();
