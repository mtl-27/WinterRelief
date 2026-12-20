# enrollVolunteer deployment notes

This repository has no infrastructure-as-code definition for API Gateway or Lambda. Configure the following manually during a reviewed deployment:

1. Package this function with `handler.py` at the ZIP root and set the Lambda handler to `handler.lambda_handler`.
2. Set `USER_POOL_ID=ap-south-1_kSIWZEQGz` and region `ap-south-1`.
3. Attach `backend/policies/enroll-volunteer-policy.json` to the function execution role after replacing `ACCOUNT_ID`. Keep the existing Lambda logging permissions.
4. Add an HTTP API route `POST /auth/enroll-volunteer`, integrate it with this Lambda, and attach the existing Cognito JWT authorizer. Add the route to the API's CORS configuration if needed.
5. Redeploy the HTTP API stage and verify the route, CORS preflight, first-time enrollment, repeat enrollment, and DonationCenters rejection.

The handler hard-codes `GroupName="Volunteers"` and does not accept a role or identity in the request. Cognito's IAM authorization reference scopes `AdminAddUserToGroup` to the user-pool resource and publishes no group-name condition key for that action. Therefore IAM cannot independently limit this permission to Volunteers; the execution role's permission technically authorizes adding users to any group in this pool. Keep this role attached only to this reviewed function, and retain the handler's fixed group name and DonationCenters rejection.
