#!/bin/bash
set -e
cd "$(dirname "$0")"
export PATH="/opt/homebrew/opt/node@24/bin:/usr/local/opt/node@24/bin:$PATH:/opt/homebrew/bin:/usr/local/bin"
umask 077
if ! command -v npm >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0])>=22?0:1)'; then
 echo "Install Node.js 24 and npm first. See README.md."
 exit 1
fi
if [ ! -d node_modules ]; then npm ci; fi
if [ ! -f .env ]; then
 echo "Start MySQL before continuing. This creates a new database called university_search if needed."
 read -r -p "MySQL username [root]: " DB_USER
 read -r -s -p "MySQL password (press Return if empty): " DB_PASSWORD
 echo
 read -r -p "New administrator email: " ADMIN_EMAIL
 read -r -s -p "New administrator password (10–128 characters): " ADMIN_PASSWORD
 echo
 export DB_USER DB_PASSWORD ADMIN_EMAIL ADMIN_PASSWORD
 export JWT_SECRET=$(node -p 'require("crypto").randomBytes(48).toString("hex")')
 node setup.js
 node --input-type=module <<'JS'
import fs from 'node:fs'
const {DB_USER,DB_PASSWORD,JWT_SECRET}=process.env
fs.writeFileSync('.env','DB_USER='+(DB_USER||'root')+'\nDB_PASSWORD_B64='+Buffer.from(DB_PASSWORD).toString('base64')+'\nJWT_SECRET='+JWT_SECRET+'\n',{mode:0o600,flag:'wx'})
JS
 unset ADMIN_EMAIL ADMIN_PASSWORD DB_PASSWORD DB_USER
else
 npm run setup
fi
if ! command -v pdftotext >/dev/null; then echo "Install Poppler for PDF extraction."; fi
if [ ! -f dist/index.html ]; then npm run build; fi
if [ "$(uname)" = Darwin ]; then
 port=$(node --input-type=module -e "import 'dotenv/config';console.log(Number(process.env.PORT||5173))" | tail -1)
 (sleep 2; open "http://127.0.0.1:$port") &
fi
npm start
