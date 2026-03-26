import pg from "pg";

const { Pool } = pg;

export function createPool() {
  const {
    PGHOST,
    PGPORT,
    PGUSER,
    PGPASSWORD,
    PGDATABASE
  } = process.env;

  if (!PGHOST || !PGPORT || !PGUSER || !PGPASSWORD || !PGDATABASE) {
    throw new Error(
      "Missing Postgres env vars (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE)"
    );
  }

  const pool = new Pool({
    host: PGHOST,
    port: Number(PGPORT),
    user: PGUSER,
    password: PGPASSWORD,
    database: PGDATABASE,
    max: 10
  });

  return pool;
}

