import fs from 'node:fs';
import path from 'node:path';

const dbFile = path.resolve(process.cwd(), 'data', 'premier-groceries.db');
for (const ext of ['', '-shm', '-wal']) {
  if (fs.existsSync(dbFile + ext)) fs.unlinkSync(dbFile + ext);
}

await import('./db.js');
console.log('Premier Groceries database cleanly re-seeded.');
