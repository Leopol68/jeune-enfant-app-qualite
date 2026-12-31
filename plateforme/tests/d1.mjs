// Base au format D1 au-dessus de sql.js : sert aux tests et à la démo dans le navigateur.
export function adapter(sql) {
  sql.run('PRAGMA foreign_keys = ON');
  const executer = (requete, valeurs) => {
    const st = sql.prepare(requete);
    try {
      st.bind(valeurs); const results = [];
      while (st.step()) results.push(st.getAsObject());
      return { results, meta: { changes: sql.getRowsModified() } };
    } finally { st.free(); }
  };
  const preparer = (requete, valeurs = []) => ({
    bind: (...v) => preparer(requete, v),
    all: async () => executer(requete, valeurs),
    first: async () => executer(requete, valeurs).results[0] ?? null,
    run: async () => executer(requete, valeurs),
    direct: () => executer(requete, valeurs),
  });
  return {
    prepare: (r) => preparer(r),
    async batch(liste) {
      sql.run('BEGIN');
      try { const r = liste.map((s) => s.direct()); sql.run('COMMIT'); return r; } catch (e) { sql.run('ROLLBACK'); throw e; }
    },
  };
}
