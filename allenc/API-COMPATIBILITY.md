# ALLEN API Compatibility

This integration is optional. Supabase is the primary account and per-user library.

## What Is Verified

The application implements the endpoint contracts supplied for this project. Automated tests use an actual local HTTP mock for sign-in, token refresh, results, score distributions, classes, notices, and study chapters. Browser integration uses the real Node app and a mocked Supabase service; ALLEN responses are explicitly intercepted as test fixtures.

The runtime **Admin → ALLEN Sync → API coverage** list records HTTP status, rows received, and rows parsed for your account. A successful HTTP response does not by itself prove that all fields mapped or that all private ALLEN APIs are supported. Unknown shapes do not create fabricated tests. API-provided pagination URLs are followed with a safety limit; unknown cursor parameters are not guessed.

## Live Service Limit

An unauthenticated GET to `https://api.allen-live.in/api/v1/tests/` returned **HTTP 403 from CloudFront** in this environment. The `allen.in` website also presented a verification page. No attempt was made to defeat those controls. No live phone number, password, OTP, or account token was provided, and no production OTP was sent.

Therefore **live sign-in, live ranks, and full private API coverage are unverified**. No public, supported comprehensive API specification was found. The app does not claim otherwise. Connect your own consenting account in Admin and inspect the actual responses to complete live verification. Do not share passwords or tokens in chat or commit them to this repository.

| Area | Configured Endpoints | Live Status |
| --- | --- | --- |
| Phone sign-in | `/api/v1/auth/sendOtp`, `/api/v1/auth/verifyOtp` | Contract-tested with a mock; live unverified |
| Form ID sign-in | `/api/v1/auth/username` | Contract-tested with a mock; live unverified |
| Test syllabus | `POST /api/v1/tests/{id}/syllabus?test_id={id}` with `x-session-id` and `sessionid` | PDF, text and 401 answers mock-tested; live unverified |
| Session refresh | `/api/v1/auth/authenticate/refresh` | 401 retry tested with a mock; live unverified |
| Tests and results | `/api/v1/tests/`, `/api/v1/custom-test/practice/v2` | Tests endpoint returned unauthenticated 403; authenticated mapping unverified |
| Schedule | `/api/v1/cal/`, `/api/v1/meetings/`, `/v1/sessions/`, `/api/v1/pages/getPage` | Mock-tested; live unverified |
| Notices | `/inbox/v2/getMessages` | Mock-tested; live unverified |
| Study | `/api/v1/active-learning/home`, `/api/v1/active-learning/library`, `/lmm-bff/api/v1/self-study/subject-tabs` | Mock-tested; live unverified |

## Accurate Ranking Boundaries

Official rank/percentile fields returned by the API are imported directly. After you edit marks, the app does not pretend that the official service reissued your result.

Recalculation requires a complete, internally consistent score distribution for the **same test and cohort**. The original candidate score is replaced once when the distribution includes that candidate. Competition position is `1 + count(strictly higher scores)`; ties are displayed as a range. Percentile is `100 * count(scores <= your edited score) / cohort size`.

An incomplete leaderboard, another test's scores, an unknown original score, or marks alone is insufficient. The app displays an unavailable rank rather than fabricating an accurate number. It does not normalize JEE shifts or infer NTA All India Rank from marks. Manually entered ranks are a separate explicit choice.

ALLEN's own public percentile-predictor article describes predictions from incomplete trend data as predictions, not guaranteed official results: <https://myexam.allen.in/jee-main-percentile-predictor-2022-calculate-your-percentile-score/>.

## Security Boundary

- Requests require the user's Admin session and are restricted to HTTPS `api.allen-live.in` or `allen.in`, port 443, without URL userinfo or redirects.
- Access/refresh tokens are scoped to the Supabase user and stay on the device.
- Android backup export excludes both `allen.auth.*` and the actual native KV prefix `client.allen.auth.*`.
- The inspector redacts tokens, sessions, passwords, cookies, and OTP fields; authentication endpoints cannot be inspected there.
- Local preview never simulates a successful ALLEN or Supabase connection. Its sample cohort is explicitly sample data.