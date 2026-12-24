const service = require('../service.cjs');
const { site } = require('./api.cjs');

// The database service over an in-memory SQLite; `plans` collects the query plan of every list
function sqliteService(accountId, plans, holder = {}) {
  const sql = new (require('node:sqlite').DatabaseSync)(':memory:');
  holder.sql = sql;
  const adapter = {
    execSync: s => sql.exec(s),
    getFirstSync: (s, ...p) => sql.prepare(s).get(...p),
    getAllSync(s, ...p) {
      if (plans)
        plans.push(
          ...sql
            .prepare('EXPLAIN QUERY PLAN ' + s)
            .all(...p)
            .map(row => row.detail),
        );
      return sql.prepare(s).all(...p);
    },
    runSync: (s, ...p) => sql.prepare(s).run(...p),
    withTransactionSync(fn) {
      sql.exec('BEGIN');
      try {
        fn();
        sql.exec('COMMIT');
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
    closeSync: () => sql.close(),
  };
  return service('database', {
    'expo-sqlite': { openDatabaseSync: () => adapter },
    zod: require('zod'),
    './api': { accountId },
    './config': site,
  });
}

module.exports = { sqliteService };
