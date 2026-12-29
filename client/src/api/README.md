# API integration status

When `EXPO_PUBLIC_API_BASE_URL` is set to the backend origin, the client loads
the public `GET /api/crops` catalog. A loading indicator, retry action, and
visible fallback error are provided; local sample crops remain available when
the API is not configured or cannot be reached.
For Android local development, use `10.0.2.2` from the emulator or the
development computer's LAN IP from a physical device. Use HTTPS for release
builds; Android release networking does not permit cleartext HTTP by default.

Authentication, garden data, preferences, and scan history remain local demo
functionality. Scan results are simulated and are not sent to a model or server.
The backend's protected routes require its own JWT session, and prediction
requires an uploaded image asset and an idempotency key; the local demo account
does not provide that session.
