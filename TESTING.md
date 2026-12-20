# Verification record

The following checks passed on Linux with Node 24 and MySQL Community Server 8.4.13.

- Seven search tests covered phrase positions, implicit AND, ranking, negation, grouping, precedence, Unicode and invalid expressions.
- The MySQL smoke test used a single batch with UTF-8 TXT, DOCX, PPTX, a text PDF and an image-only PDF. All five matched the same phrase.
- Verified student approval, faculty membership in two departments, admin-only endpoints, cross-department search exclusion, direct download denial, unauthorized deletion denial, duplicate rejection and replacement of indexed text.
- Confirmed visibility updates, owner deletion, failed job display through the API and manual retry with an incremented attempt count.
- Chromium exercised administrator login, upload, indexing, phrase search, management navigation and logout. A 390-pixel viewport showed no horizontal page overflow in Library.
- After the Node server restarted, the uploaded document remained searchable from MySQL.

macOS Finder launch, Windows operation, large-scale performance and production deployment were not tested.
