// Run on Vercel after the build: brings the production database up to date with schema.prisma
// (`prisma db push`, which refuses changes that would lose data) and runs the idempotent seeds
// (sections, demo products, photos). Skipped for preview deploys and non-Postgres databases.
const { execSync } = require('child_process');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const url = process.env.DATABASE_URL || '';
if (process.env.VERCEL && process.env.VERCEL_ENV !== 'production') {
  console.log(`deploy-db: skipped for ${process.env.VERCEL_ENV} deploy`);
} else if (!/^postgres(ql)?:\/\//.test(url)) {
  console.log('deploy-db: skipped, DATABASE_URL is not Postgres');
} else {
  const run = (cmd) => execSync(cmd, { stdio: 'inherit', cwd: path.join(__dirname, '..') });
  run('npx prisma db push --skip-generate');
  run('npm run seed:all');
}
