// Seeds (or re-seeds) the SQLite database from data/source + data/generated.
// Usage: npm run db:seed            (seeds only an empty DB)
//        npm run db:reset           (wipes and re-seeds everything)
import { openDatabase, dbPath } from "../lib/db";
import { seedDatabase } from "../lib/seed";

const force = process.argv.includes("--reset");
const conn = openDatabase();
console.log(`Database: ${dbPath()}`);
try {
  seedDatabase(conn, { log: console.log, force });
} finally {
  conn.close();
}
