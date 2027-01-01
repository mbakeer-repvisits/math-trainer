# Math Trainer server

Accounts, subscriptions, activation codes and device binding for the training app.

- `npm install`
- `npm run build`   (copies the question bank into `content.js`)
- `npm start`       (needs `DATABASE_URL` and `ADMIN_PASSWORD`)

Endpoints: `/api/signup`, `/api/login`, `/api/activate`, `/api/me`, `/api/content`, `/api/demo`,
`/api/admin/login`, `/api/admin/overview`, `/api/admin/codes`, `/api/admin/accounts/:id/{reset-device,status,extend,delete}`.
