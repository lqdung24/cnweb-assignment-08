# Backend RBAC

Node.js 22+, Express 5, MongoDB, Mongoose ODM, bcryptjs, JWT.

```text
backend/
├── app.js                       # CORS, routes /api/v1, health, errors
├── server.js                    # Startup/shutdown, listen after DB connection
├── seed.js                      # Fixed catalog/roles; private user input, no reset
├── seed-users.example.json       # Template, no real credentials
├── config/database.js           # Shared Mongoose connection, local/Atlas
├── models/{Permission,Role,User}.js
├── middleware/auth.js           # Bearer JWT, permission check
├── routes/{auth,users,roles,permissions}.js
├── utils/
│   ├── http.js                  # HttpError, views, paging/sort
│   ├── validation.js            # Allow-list and domain validation
│   ├── rbac.js                  # Permission sets, last admin, catalog validation
│   └── mutation.js              # Serial writes/recheck auth in one process
├── scripts/
│   ├── database.js              # Ping and create collection/index, no reset
│   └── ui-preview.js            # Isolated synthetic verification DB
├── test/                        # Unit tests, no DB required
└── integration/rbac.test.js      # Actual HTTP + local MongoDB tests
```

All required API routes are mounted. Auth uses database permissions per request.
Business errors are JSON `{error:{code,message,details?}}`. Passwords never
appear in API views. Default-role assignment happens in API, not in the model.

From repository root:

```bash
npm run check
npm test
npm run test:integration
npm run db:init --workspace backend
npm run db:check --workspace backend
npm run seed --workspace backend
npm run dev:backend
```

Before seed: copy `seed-users.example.json` to `seed-users.local.json`,
replace all placeholders, add SEED_USERS_FILE/password env vars privately.
Seed only accepts an empty DB and validates all users before opening DB.
It does not reset or repair partial seed writes.

`--atlas` is supported by `db:init`, `db:check` and seed. Do not use live
Atlas credentials in tests. Actual user data has not been seeded automatically.

The mutation mutex protects one Node process. Before scaling replicas/processes,
replace it with an appropriate DB transaction/distributed-lock design.

Feature checklist, design explanations and outstanding external requirements:
[`../TODO.md`](../TODO.md).
