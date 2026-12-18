# createBundle Lambda

Creates a donation bundle from an API Gateway Lambda proxy request and inserts it into DynamoDB. The request mirrors the fields collected by the frontend create form. The frontend currently stores demo data in browser local storage; it does not call this Lambda yet.

## Request schema

Send a JSON object as the API Gateway event's `body`:

```json
{
  "centerId": "Northside Community Centre",
  "items": [
    {
      "title": "Warm layers for families",
      "category": "Warm Clothes"
    }
  ],
  "quantity": 24,
  "location": {
    "address": "18 Willow Lane, Northside",
    "instructions": "Ask for Maya at the front desk."
  }
}
```

- `centerId`: required non-empty centre name (up to 80 characters).
- `items`: required non-empty array. Each entry has exactly `title` (3–70 characters) and `category` (`Blankets`, `Jackets`, or `Warm Clothes`).
- `quantity`: required positive integer up to 5000; booleans and decimal values are rejected.
- `location`: required object with `address` (8–200 characters) and optional `instructions` (up to 300 characters). No other keys are accepted.

Unknown fields and unsupported values are rejected. JSON request bodies and base64-encoded JSON bodies (`isBase64Encoded: true`) are supported. Malformed events, base64, UTF-8, JSON, or schema return `400`.

## Configuration and responses

| Variable | Required | Purpose |
| --- | --- | --- |
| `TABLE_NAME` | Yes | DynamoDB table name, e.g. `WinterRelief-Bundles`. Whitespace-only values are rejected. |

The function uses `ap-south-1` and the boto3 DynamoDB resource API. AWS credentials must come from the normal SDK credential chain, such as the Lambda execution role. The role needs `dynamodb:PutItem` on this table only.

Success returns `201`; invalid client input returns `400`; unexpected configuration or AWS failures return `500` without exposing internal exception details. Responses include JSON and permissive CORS headers for browser integration. The stored record gets a UUID `bundleId`, `AVAILABLE` status, an empty `claimedBy`, and UTC ISO 8601 `createdAt` and `updatedAt` values.

Lambda entry point: `handler.lambda_handler`.
