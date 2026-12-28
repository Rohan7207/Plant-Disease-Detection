# API integration status

The client currently has no implemented backend API contract. The configured
`EXPO_PUBLIC_API_BASE_URL` in `.env.example` is a placeholder and is not read by
the application. Authentication, garden data, preferences, and scan images are
handled locally; predictions use fixed sample data and are not sent to a model
or server.

Do not add request methods to `client.ts`, `auth.api.ts`, `plants.api.ts`,
`batches.api.ts`, `predictions.api.ts`, or `dashboard.api.ts` until the backend
provides the corresponding paths, methods, request and response schemas,
authentication/session rules, and image-upload behavior. No endpoint or response
shape is assumed here.
