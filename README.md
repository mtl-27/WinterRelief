# WinterRelief

### Neighbors helping neighbors through winter cold waves.

WinterRelief is a winter cold-wave relief matcher that connects donation centres with volunteers who can collect and deliver supplies to people and shelters in need.

**Live application:** [winterrelief.amplify.app](https://winterrelief.amplify.app)<br />
**GitHub repository:** [mtl-27/WinterRelief](https://github.com/mtl-27/WinterRelief)

## The problem

During a winter cold wave, useful supplies can be available locally while people and shelters still need help getting them. Donation centres and volunteers need a straightforward way to coordinate what is available, who has claimed a delivery, and whether it has been picked up and delivered.

## The solution

WinterRelief provides two role-based workspaces. Donation centres publish winter-supply bundles with collection details. Volunteers browse available bundles, claim one, and update its delivery status as they complete the handoff. Cognito authenticates users, API Gateway validates JWTs, and backend handlers use verified claims for role and ownership checks.

The implemented application roles are **Donation Centre** and **Volunteer**. Shelters and people in need are delivery destinations, not user roles; an administrator may assign Donation Centre membership but is not a separate application role.

The dashboards synchronize with the API every 10 seconds and refresh when the browser regains focus or visibility. Mutations also refresh the list immediately. If a concurrent action makes a bundle stale, the frontend handles the conflict response and fetches the latest server state.

## Features

### Donation centres

- Sign in using the Cognito-backed authentication flow.
- Create bundles with a title, supported category, quantity, pickup address, and optional instructions.
- View and track bundles associated with the authenticated centre.
- Bundle ownership is derived from the Cognito subject (`sub`), not a centre ID submitted by the browser.

### Volunteers

- Sign in with Google through Cognito or use the email/password flow.
- Enroll in the Volunteers group through the protected enrollment endpoint when entering the volunteer workspace without an application group.
- Browse available bundles and see their own claimed deliveries.
- Claim an available bundle and advance it through pickup and delivery.
- Update delivery status only for a bundle claimed by their authenticated Cognito subject.

### Delivery lifecycle

```text
AVAILABLE → CLAIMED → PICKED_UP → DELIVERED
```

## Application Screenshots

These screenshots show the public application, both role workspaces, bundle creation, and the AWS request flow.

### WinterRelief homepage

![WinterRelief public homepage with the winter-relief introduction and role entry points](docs/screenshots/homepage.png)

*The public homepage introduces the service and links visitors to the centre and volunteer sign-in flows.*

### Donation Centre dashboard

![Donation Centre dashboard displaying bundle tracking and centre workspace navigation](docs/screenshots/donation-centre-dashboard.png)

*Donation Centre users review bundle activity and open the bundle creation form.*

### Create Donation Bundle

![Create Donation Bundle form with item, quantity, pickup address, and instructions fields](docs/screenshots/create-bundle.png)

*The form captures the supply and pickup details used to create an available bundle.*

### Volunteer dashboard

![Volunteer dashboard showing available bundles and delivery actions](docs/screenshots/volunteer-dashboard.png)

*Volunteers browse available bundles and manage their claimed deliveries.*

### AWS architecture

![WinterRelief AWS architecture showing the React frontend, Cognito, API Gateway, Lambda functions, and DynamoDB](docs/screenshots/aws-architecture.png)

*Cognito authenticates users, API Gateway validates JWTs, and Lambda functions apply role and ownership checks around DynamoDB operations.*

## User workflow

1. A visitor opens the public homepage and chooses **Donate supplies** or **Become a volunteer**.
2. The shared authentication page preserves the selected workspace through Google OAuth or email/password sign-in.
3. Cognito issues an ID token. The browser sends it as a Bearer token when calling the API.
4. API Gateway validates the token with its Cognito JWT authorizer. Lambda handlers read verified identity and group claims from the request context.
5. An approved Donation Centre creates a bundle. Its `centerId` is taken from the authenticated user's `sub`.
6. A Volunteer lists available bundles, claims one, and records pickup and delivery. The backend checks the volunteer identity and permitted status transition on each write.
7. The dashboard refreshes after mutations and on its polling, focus, and visibility schedule so users see current server state.

Donation Centre group assignment is an administrator responsibility. The enrollment endpoint only adds a user to `Volunteers`; it does not grant the DonationCenters role.

## Technology stack

| Area | Technologies |
| --- | --- |
| Frontend | React, Vite, JavaScript, CSS |
| Authentication | AWS Amplify JavaScript libraries, Amazon Cognito, Google federation |
| HTTP/API | Amazon API Gateway HTTP API, Cognito JWT authorizer |
| Compute | AWS Lambda (Python handlers) |
| Data | Amazon DynamoDB |
| Frontend hosting | AWS Amplify Hosting |
| Tests | Node.js built-in test runner; Python `unittest` with mocked AWS calls |

## AWS architecture

Amplify Hosting serves the React single-page application. The app uses Amplify Auth with the Cognito User Pool for email/password and Google federated sign-in. Cognito returns an ID token containing identity and group claims. For API requests, the frontend sends that ID token in the `Authorization: Bearer` header. API Gateway's JWT authorizer validates the token before routing requests to Lambda.

The four bundle Lambdas read and write bundle items in DynamoDB. The enrollment Lambda uses Cognito administrative APIs to check a caller's groups and, where allowed, add the caller to `Volunteers`.

```mermaid
flowchart LR
    Browser[User's browser]
    Hosting[AWS Amplify Hosting]
    React[WinterRelief React app]
    AuthLib[AWS Amplify Auth]
    Cognito[Amazon Cognito User Pool<br/>Google federation and application groups]
    APIGW[Amazon API Gateway HTTP API<br/>Cognito JWT authorizer]
    Create[createBundle Lambda]
    List[listBundles Lambda]
    Claim[claimBundle Lambda]
    Status[updateBundleStatus Lambda]
    Enroll[enrollVolunteer Lambda]
    DB[(Amazon DynamoDB<br/>WinterRelief bundles)]

    Browser -->|Load application| Hosting
    Hosting --> React
    React --> AuthLib
    AuthLib <-->|Sign-in and OAuth callback| Cognito
    Cognito -->|ID token with verified claims| React
    React -->|Bearer ID token and API request| APIGW
    APIGW -->|Validated request context claims| Create
    APIGW -->|Validated request context claims| List
    APIGW -->|Validated request context claims| Claim
    APIGW -->|Validated request context claims| Status
    APIGW -->|Validated request context claims| Enroll
    Create -->|PutItem| DB
    List -->|Paginated Scan and role filtering| DB
    Claim -->|Conditional UpdateItem| DB
    Status -->|Conditional ownership and status update| DB
    Enroll <-->|Read groups and add Volunteers membership| Cognito
```

The repository contains Lambda source, tests, and selected IAM/CORS documents. It does not contain an API Gateway or Lambda infrastructure-as-code definition, so the deployed integrations and authorizer attachment must be managed and verified in AWS.

## API endpoints

The frontend calls these routes. A valid Cognito JWT is required; the backend handlers expect verified claims at `event.requestContext.authorizer.jwt.claims`.

| Method and path | Purpose | Required application role / checks |
| --- | --- | --- |
| `GET /bundles` | List bundles; optional `status` filter accepts `AVAILABLE`, `CLAIMED`, `PICKED_UP`, or `DELIVERED`. | `DonationCenters` sees bundles with its own `centerId`. `Volunteers` sees available bundles and bundles claimed by its own subject. |
| `POST /bundles` | Create a bundle. Body contains `items` (title and category), positive integer `quantity`, and nested `location` (address and optional instructions). | `DonationCenters`. `centerId` is assigned from the verified `sub`; the browser does not supply identity. |
| `POST /bundles/claim` | Claim a bundle. Body: `{"bundleId":"…"}`. | `Volunteers`. `claimedBy` comes from verified `sub`; only an `AVAILABLE` item can be claimed. |
| `PATCH /bundles/status` | Advance a delivery. Body: `{"bundleId":"…","status":"PICKED_UP"}` or `DELIVERED`. | `Volunteers`; the caller must own the claim, and the previous status must match the permitted transition. |
| `POST /auth/enroll-volunteer` | Check enrollment and add the authenticated user to the `Volunteers` Cognito group when eligible. No client-selected user or role is accepted. | Valid JWT and verified Cognito username. Existing `DonationCenters` members are rejected; existing `Volunteers` membership is idempotent. |

Bundle creation accepts categories `Blankets`, `Jackets`, and `Warm Clothes`; titles are 3–70 characters, quantity is 1–5000, and the pickup address is 8–200 characters. Instructions are optional and limited to 300 characters. The implementation also accepts a legacy `centerId` on create requests but ignores it in favor of the JWT subject.

The handlers return JSON. Create returns `201`; list, claim, status update, and enrollment return `200` on success. Depending on the route, errors include `400` for invalid input, `401` for missing claims, `403` for role or ownership denial, `404` for a missing bundle, `409` for stale/invalid concurrent state, `405` for an invalid status-update method, and `500` for unexpected server failures. Responses include CORS headers.

## DynamoDB data model

Bundle handlers address items using `bundleId`. The create handler writes records with this shape:

| Attribute | Meaning |
| --- | --- |
| `bundleId` | Generated UUID used by handlers as the item key. |
| `centerId` | Cognito `sub` of the Donation Centre that created the bundle. |
| `items` | Array of item objects with `title` and `category`. |
| `quantity` | Positive integer. |
| `location` | Object containing `address` and optional `instructions`. |
| `status` | `AVAILABLE`, `CLAIMED`, `PICKED_UP`, or `DELIVERED`. |
| `claimedBy` | Empty before claim; then the claiming Volunteer’s Cognito `sub`. |
| `createdAt`, `updatedAt` | UTC ISO 8601 timestamps. |

`claimBundle` conditionally updates only an item whose status is `AVAILABLE`. `updateBundleStatus` conditionally checks both the expected current status and `claimedBy`. `listBundles` paginates DynamoDB `Scan` responses and applies role filtering in the handler. The repository does not define table infrastructure, secondary indexes, or a full table key schema; those should be confirmed in the deployed DynamoDB configuration.

## Security and reliability

- API Gateway is expected to validate Cognito JWTs before invoking protected routes; Lambda handlers use claims from the authorizer context.
- Backend role checks distinguish `DonationCenters` and `Volunteers`; users without an application group do not get dashboard access.
- Centre ownership and volunteer identity come from verified Cognito claims, never from form/query identity values.
- Claim writes use a DynamoDB condition requiring `AVAILABLE`, preventing two successful claims of the same bundle.
- Status updates require both the owning volunteer and the expected preceding state.
- Conditional-write failures are converted into not-found, forbidden, or conflict responses as appropriate. The frontend handles `409` by refreshing from the API.
- API calls use the Cognito ID token as a Bearer token.
- Dashboard reads poll every 10 seconds and refresh on visibility/focus; in-flight GETs are coordinated, and failed refreshes retain the current displayed list.
- Volunteer enrollment is protected, uses the authenticated Cognito username, and can only add the literal `Volunteers` group. The execution role policy is documented separately in the enrollment deployment notes.

## Repository layout

```text
WinterRelief/
├── README.md
├── frontend/
│   ├── package.json
│   ├── package-lock.json
│   ├── index.html
│   ├── vite.config.js
│   ├── eslint.config.js
│   ├── public/
│   │   ├── favicon.svg
│   │   └── icons.svg
│   └── src/
│       ├── App.jsx                 # Homepage, authentication and route flow
│       ├── App.css
│       ├── index.css
│       ├── main.jsx
│       ├── refinements.css
│       ├── amplify.js              # Amplify/Cognito client configuration
│       ├── auth.js                 # Auth helpers and Cognito group mapping
│       ├── enrollment.js           # Volunteer enrollment API call
│       ├── data/
│       │   ├── bundles.js          # Authenticated bundle API client
│       │   ├── bundles.test.js     # Mutation refresh/conflict tests
│       │   ├── bundleSync.js       # Polling and focus/visibility synchronization
│       │   └── bundleSync.test.js  # Synchronization lifecycle tests
│       └── components/
│           ├── DashboardApp.jsx    # Centre and Volunteer workspaces
│           └── dashboard.css
└── backend/
    ├── api-cors.json
    ├── trust-policy.json
    ├── policies/
    └── functions/
        ├── createBundle/
        ├── listBundles/
        ├── claimBundle/
        ├── updateBundleStatus/
        └── enrollVolunteer/
```

Each Lambda directory contains its handler and a `test_handler.py` unit test module. The enrollment function also includes deployment notes, and `createBundle` includes request-schema documentation.

## Local setup

### Frontend

Prerequisites: Node.js `^20.19.0` or `>=22.12.0` and npm, matching the Vite engine requirement recorded in the frontend lockfile.

From the repository root:

```sh
cd frontend
npm install
npm run dev
```

Vite serves the app at its default local development address (`http://localhost:5173/`). The Cognito OAuth redirect list in `src/amplify.js` includes this local origin and the live Amplify Hosting origin. To use authentication locally, the corresponding callback/sign-out URLs and Google provider must also be configured in the Cognito app client.

The frontend currently contains the deployed API base URL and Cognito client configuration in source files; no frontend `.env` variables are defined by the project. Local development runs the frontend locally but still calls the configured API. There is no local backend server or mock bundle fallback in this repository.

### Backend functions

There is no root Python dependency manifest or local Lambda service configuration. The unit tests use Python's standard `unittest` framework and mock AWS calls. Handler deployment requires the corresponding Lambda environment variables and IAM permissions described in the function documentation and policy files.

## Tests and build

Run frontend tests and build from `frontend/`:

```sh
npm test
npm run build
```

Run each backend suite separately from the repository root:

```sh
python -m unittest -v backend.functions.createBundle.test_handler
python -m unittest -v backend.functions.listBundles.test_handler
python -m unittest -v backend.functions.claimBundle.test_handler
python -m unittest -v backend.functions.updateBundleStatus.test_handler
python -m unittest -v backend.functions.enrollVolunteer.test_handler
```

The backend test modules each import a local module named `handler`, so use separate Python invocations as shown rather than importing all five test modules into one `unittest` process. The frontend package also defines `npm run lint`.

## Deployment overview

1. Build and host the frontend with AWS Amplify Hosting. Keep the Cognito sign-in and sign-out callback URLs aligned with the local and deployed origins.
2. Package each Lambda separately with its `handler.py` at the ZIP root and configure the handler entry point as `handler.lambda_handler`.
3. Configure each function's environment and least-privilege execution role. Bundle handlers use `TABLE_NAME`; volunteer enrollment uses `USER_POOL_ID` and Cognito group-management permissions. Deployment region and other function settings must match the target AWS environment.
4. Configure the API Gateway HTTP API routes and integrations, attach the Cognito JWT authorizer to protected routes, and configure CORS for the frontend.
5. Deploy and verify the API integrations and authorization behavior before publishing the corresponding frontend build.

The repository does not provide CloudFormation, AWS SAM, CDK, Terraform, or a complete API Gateway route export. `backend/functions/enrollVolunteer/DEPLOYMENT.md` contains the enrollment-specific manual configuration notes. Exact deployed infrastructure settings should be checked in AWS rather than inferred from this repository.

## Potential future improvements (planned, not implemented)

- Add an infrastructure-as-code definition for the API, functions, roles, table, and authorizer configuration.
- Replace the full-table scan in bundle listing with access patterns backed by suitable DynamoDB indexes as usage requirements become clear.
- Add browser-level end-to-end tests for OAuth redirects, role denial, responsive layouts, and real API interactions.
- Add deployment automation and environment-specific configuration outside the application source.
- Add operational dashboards and alarms for API/Lambda failures and DynamoDB throttling.

## AI Tools Used

- **OpenAI Codex** – assisted with implementation, debugging, code improvements, and project documentation.
- **GitHub Copilot** – assisted with code suggestions, frontend improvements, test development, and documentation.

AI-generated suggestions were reviewed, modified where necessary, and tested before being integrated into the project.

## Acknowledgements

WinterRelief is submitted for **AWS Winter Hacks**. Thanks to the hackathon organizers and judges, and to the React, Vite, AWS Amplify, and Lucide open-source communities. The AWS infrastructure components listed above are AWS managed services.
