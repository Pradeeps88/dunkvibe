// Picks the Prisma datasource provider from DATABASE_URL so the same schema works for
// local SQLite (file:./dev.db) and production PostgreSQL (postgres://...). Run before `prisma generate`.
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const url = process.env.DATABASE_URL || '';
const provider = /^postgres(ql)?:\/\//.test(url) ? 'postgresql' : 'sqlite';
const file = path.join(__dirname, 'schema.prisma');
const src = fs.readFileSync(file, 'utf8');
const out = src.replace(/(datasource db \{[^}]*provider\s*=\s*)"[^"]+"/, `$1"${provider}"`);
if (out !== src) fs.writeFileSync(file, out);
console.log(`Prisma provider: ${provider}`);
