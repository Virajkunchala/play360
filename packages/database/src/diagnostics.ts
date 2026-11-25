export function databaseFailureHint(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT') {
    return 'PostgreSQL is not reachable. Without Docker, run npm run db:local in another terminal and keep it open, then retry.';
  }
  if (code === '28P01') return 'PostgreSQL rejected authentication. Check DATABASE_URL credentials against the database server.';
  if (code === '3D000') return 'The configured database does not exist. Start the local helper or create the database on your server.';
  if (code === 'EEXIST') return 'The requested key output file already exists. Choose a new private output filename.';
  return 'Check environment, arguments and database state. Raw credentials and SQL details are suppressed.';
}
