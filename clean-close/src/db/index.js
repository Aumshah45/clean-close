import { migrationRunner, sql } from '@forge/sql';
import { MIGRATIONS } from './schema.js';

export { sql };

/**
 * Apply any migrations that haven't run yet and return the names applied.
 * The runner is idempotent, so calling this more than once is safe.
 */
export async function applyMigrations() {
  let runner = migrationRunner;
  for (const [name, statement] of MIGRATIONS) {
    runner = runner.enqueue(name, statement);
  }
  return runner.run();
}

// Memoised per warm function instance, so resolvers pay the migration check at
// most once per container instead of on every call.
let schemaReady;

/**
 * Make sure the schema exists before a resolver touches the database. This
 * covers the window between a deploy and the lifecycle trigger firing.
 */
export function ensureSchema() {
  if (!schemaReady) {
    schemaReady = applyMigrations().catch((error) => {
      schemaReady = undefined; // let the next call retry
      throw error;
    });
  }
  return schemaReady;
}
