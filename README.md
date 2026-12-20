# UniSearch | University Document Search Engine

A local academic project with four engines, a React interface, an Express API and a MySQL 8 database. The same server provides the UI and API. There are no built-in accounts or preloaded search results.

## Start on macOS

Use Node.js 24 LTS with npm, MySQL 8.4, Poppler and Tesseract. The launcher expects MySQL on 127.0.0.1 port 3306. MySQL Workbench alone does not provide a server. If you already have MySQL running, use that installation.

For a new Mac with Homebrew installed, run these commands in Terminal.

    brew install node@24 mysql@8.4 poppler tesseract
    brew services start mysql@8.4
    export PATH="$(brew --prefix node@24)/bin:$PATH"

Open Terminal in the extracted university-document-search-mysql folder and run

    bash Start_UniSearch.command

Enter your local MySQL credentials, then choose your administrator email and a password of 10–128 characters. The setup creates university_search and three starter departments. The browser opens at http://127.0.0.1:5173. Leave the terminal open. Press Control+C to stop. Use the same command next time. An existing admin password is never reset by the launcher. If the Node version is installed through the versioned Homebrew formula, use the export above in each new Terminal or add it to your shell profile.

The first installation requires internet for npm. The compiled web interface is included. To rebuild after changing the React code, run npm run build and restart. No separate Vite server is needed.

## Manual setup for a custom database, Windows or Linux

1. Install the prerequisites above. Make sure pdftotext, pdftoppm and tesseract are on PATH. Only PDFs need Poppler. Image-only PDFs also need Tesseract.
2. Run npm ci. Copy .env.example to .env and fill in the database settings, ADMIN_EMAIL and ADMIN_PASSWORD. Generate a JWT_SECRET by running the command below and paste the output into .env.

       node -p "require('crypto').randomBytes(48).toString('hex')"

3. Use an empty database or a new database name. Use a MySQL account with permission to create the database and tables or precreate the database and grant access only to it. The schema does not migrate older installations.
4. Run npm run setup. Remove ADMIN_EMAIL and ADMIN_PASSWORD from .env after creating the first administrator. Run npm start.
5. Visit http://127.0.0.1:5173 unless you changed PORT. Use one server per database. Startup requeues unfinished processing jobs.

Keep .env private. The Mac launcher stores the MySQL password as reversible Base64 to preserve punctuation. This file contains secrets. Do not submit it with coursework. Prefer a dedicated database account. For a different database password, remove DB_PASSWORD_B64 and configure DB_PASSWORD in .env.

## Quick demonstration

1. Sign in as administrator. In Departments add or rename departments. Referenced departments cannot be deleted.
2. In People create a faculty account with two departments. Students may self-register by selecting one department by name. As admin, check the student's affiliation, tick Active and save access. Saving access invalidates the user's earlier session. Admins can disable accounts by clearing Active.
3. Sign in as faculty. Upload the two text examples from examples/ with Department only selected. Choose one faculty department. See indexing status in Library. Admins see worker process IDs and can retry failed jobs under Monitor.
4. Search for "machine learning" including the quotation marks. Only the file with adjacent words should match. Try machine AND learning to find both, then (machine OR database) AND NOT robotics. Operators are uppercase. Unquoted adjacent words imply AND. The index covers document content. Use Library to filter metadata.
5. A student outside the selected department cannot find or download these documents. Owners and admins retain access. University visibility includes every active signed-in account. Private permits only the owner and administrators. The default upload visibility is University.
6. Try replacing a document in Library. Replacement removes the previous content and index immediately. A failed replacement requires a valid new upload. Keep originals. Delete permanently removes the file and postings.

## Source map

| Engine | Files | Behavior |
|---|---|---|
| 1 | engines/1-processing | Three forked Node workers use IPC, extraction, OCR and tokenization. Jobs time out after 90 seconds. Failed jobs support manual retry. |
| 2 | engines/2-search | Boolean parsing, positional phrases, set operations, smoothed TF-IDF on permitted documents, ten results per page. |
| 3 | engines/3-index | MySQL InnoDB schema, connection pool, transactions, index updates, stored files and queue state. A row lock serializes index writes while extraction runs in parallel. |
| 4 | engines/4-interface, server.js, auth.js | React, Express, JWT in an HTTP-only cookie, password hashing with scrypt, server-side permission checks and live status events. |

setup.js creates the schema. In MySQL Workbench connect to the configured database server and run

    USE university_search;
    SHOW TABLES;
    SELECT id,title,status,tokens FROM documents;
    SELECT doc,attempts,error FROM jobs;
    SELECT term,df FROM terms ORDER BY df DESC LIMIT 20;
    SELECT term,doc,tf,positions FROM postings LIMIT 20;

## Tests

Run npm test for seven search tests. For integration testing use a fresh disposable database with the three starter departments. Start the app, then in another terminal set ADMIN_EMAIL and ADMIN_PASSWORD for the test administrator in the test environment and run

    node tests/smoke.mjs

The test creates two accounts, keeps them in the test database and removes its test documents. Optionally append paths to DOCX, PPTX and PDF fixtures, each containing the phrase "machine learning" and excluding "obsolete". See TESTING.md for executed checks.

## Scope

The app binds to loopback for local review. It is a single API process with three extraction processes. It has no multi-server coordinator, high-availability deployment, virus scanner or institutional sign-on. Use trusted classroom documents. Production rollout would need isolation for file parsing, TLS, operational backups and capacity testing. Throughput and latency targets have not been benchmarked.

Each batch accepts up to 10 files of 10 MiB each, as one transaction. Duplicate bytes for the same owner reject the batch. TXT must be UTF-8. DOCX imports main document text and PPTX imports slides. Legacy DOC and PPT are unsupported. English OCR runs only if the PDF has no extractable text, on its first five pages. Mixed scanned and text PDFs may have missing text. Index limits are 2 million extracted characters and 200,000 words per file. Search and library lists are intended for classroom-scale data.
