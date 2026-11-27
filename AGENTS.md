# House Vacancy Finder

- The site preserves the uploaded rental finder's two pages. Source HTML, CSS, and browser modules live in `public/`; `scripts/publish.mjs` copies and bundles them to `dist/`. Do not edit generated `dist/` files.
- `netlify/server/index.ts` owns `/api/*`. Keep static pages outside that routing scope and keep browser requests same-origin. Public queries expose only available listings; account queries and updates use the verified Netlify Identity user ID.
- Define relational data in `db/schema.ts` and generate the corresponding Drizzle migration under `netlify/database/migrations/`. Use Netlify Blobs for photo bytes and store only photo keys in Postgres. Sample listings have no owner or public contact information.
- Keep existing snake_case API fields stable while using camelCase names internally. Return JSON API errors without disclosing request bodies, account credentials, or database connection details.
- Node.js 24 is required for Netlify Server. Netlify Dev does not emulate Identity, so exercise landlord account flows on a deploy.
