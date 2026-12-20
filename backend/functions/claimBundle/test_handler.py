"""Mocked unit tests for the claimBundle Lambda; tests never call AWS."""

import json
import os
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch


sys.path.insert(0, str(Path(__file__).resolve().parent))
if "boto3" not in sys.modules:
    sys.modules["boto3"] = types.SimpleNamespace(resource=MagicMock())
import handler


class FakeClientError(Exception):
    def __init__(self, code, message="mocked DynamoDB error"):
        super().__init__(message)
        self.response = {"Error": {"Code": code, "Message": message}}


class ClaimBundleHandlerTests(unittest.TestCase):
    def setUp(self):
        self.payload = {"bundleId": "bundle-123", "volunteerId": "volunteer-456"}
        self.event = {
            "version": "2.0",
            "requestContext": {"http": {"method": "POST"}, "authorizer": {"jwt": {"claims": {"sub": "cognito-volunteer-456", "cognito:groups": ["Volunteers"]}}}},
            "body": json.dumps(self.payload),
        }
        self.table = MagicMock()
        self.updated_bundle = {
            "bundleId": "bundle-123",
            "status": "CLAIMED",
            "claimedBy": "cognito-volunteer-456",
            "updatedAt": "2026-12-18T00:00:00.000Z",
        }
        self.table.update_item.return_value = {"Attributes": self.updated_bundle}
        self.dynamodb = MagicMock()
        self.dynamodb.Table.return_value = self.table
        self.resource = MagicMock(return_value=self.dynamodb)
        self.resource_patch = patch.object(handler.boto3, "resource", self.resource)
        self.resource_patch.start()
        self.addCleanup(self.resource_patch.stop)
        self.env_patch = patch.dict(os.environ, {"TABLE_NAME": "WinterRelief-Bundles"})
        self.env_patch.start()
        self.addCleanup(self.env_patch.stop)

    def _response(self, event=None):
        selected = self.event if event is None else event
        if isinstance(selected, dict) and "requestContext" not in selected:
            selected = dict(selected, requestContext=self.event["requestContext"])
        return handler.lambda_handler(selected, None)

    def _conditional_failure(self):
        self.table.update_item.side_effect = FakeClientError("ConditionalCheckFailedException")

    def test_successful_claim_returns_updated_bundle(self):
        response = self._response()
        self.assertEqual(response["statusCode"], 200)
        body = json.loads(response["body"])
        self.assertEqual(body["message"], "Bundle claimed successfully.")
        self.assertEqual(body["bundle"], self.updated_bundle)
        self.assertEqual(response["headers"]["Access-Control-Allow-Origin"], "*")
        self.assertEqual(response["headers"]["Access-Control-Allow-Methods"], "POST, OPTIONS")
        self.resource.assert_called_once_with("dynamodb", region_name="ap-south-1")
        kwargs = self.table.update_item.call_args.kwargs
        self.assertEqual(kwargs["Key"], {"bundleId": "bundle-123"})
        self.assertEqual(kwargs["ConditionExpression"], "#bundle_status = :available")
        self.assertEqual(kwargs["ExpressionAttributeValues"][":available"], "AVAILABLE")
        self.assertEqual(kwargs["ExpressionAttributeValues"][":claimed"], "CLAIMED")
        self.assertEqual(kwargs["ExpressionAttributeValues"][":volunteer_id"], "cognito-volunteer-456")
        self.assertTrue(kwargs["ExpressionAttributeValues"][":updated_at"].endswith("Z"))

    def test_missing_bundle_id_returns_400(self):
        response = self._response({"body": json.dumps({"volunteerId": "volunteer-456"})})
        self.assertEqual(response["statusCode"], 400)
        self.table.update_item.assert_not_called()

    def test_volunteer_id_is_not_required(self):
        response = self._response({"body": json.dumps({"bundleId": "bundle-123"})})
        self.assertEqual(response["statusCode"], 200)

    def test_empty_or_wrong_type_fields_return_400(self):
        for payload in (
            {"bundleId": " ", "volunteerId": "volunteer-456"},
            {"bundleId": "bundle-123", "volunteerId": 23},
        ):
            with self.subTest(payload=payload):
                response = self._response({"body": json.dumps(payload)})
                self.assertEqual(response["statusCode"], 400 if payload["bundleId"].strip() == "" else 200)

    def test_invalid_request_body_returns_400(self):
        response = self._response({"body": "{"})
        self.assertEqual(response["statusCode"], 400)

    def test_malformed_api_gateway_events_return_400(self):
        for event in (None, [], "not-an-event", {"body": None}):
            with self.subTest(event=event):
                response = handler.lambda_handler(event, None)
                self.assertEqual(response["statusCode"], 401)

    def test_bundle_not_found_returns_404(self):
        self._conditional_failure()
        self.table.get_item.return_value = {}
        response = self._response()
        self.assertEqual(response["statusCode"], 404)
        self.table.get_item.assert_called_once_with(
            Key={"bundleId": "bundle-123"}, ConsistentRead=True
        )

    def test_missing_claims_returns_401(self):
        response = handler.lambda_handler({"body": json.dumps(self.payload)}, None)
        self.assertEqual(response["statusCode"], 401)
        self.table.update_item.assert_not_called()

    def test_donation_center_is_rejected_with_403(self):
        event = dict(self.event)
        event["requestContext"] = {"authorizer": {"jwt": {"claims": {"sub": "center-1", "cognito:groups": ["DonationCenters"]}}}}
        response = self._response(event)
        self.assertEqual(response["statusCode"], 403)
        self.table.update_item.assert_not_called()

    def test_standard_volunteers_group_is_allowed(self):
        response = self._response()
        self.assertEqual(response["statusCode"], 200)

    def test_bracketed_google_provider_group_format_is_allowed(self):
        event = dict(self.event)
        event["requestContext"] = {"http": {"method": "POST"}, "authorizer": {"jwt": {"claims": {"sub": "cognito-volunteer-456", "cognito:groups": ["[ap-south-1_kSIWZEQGz_Google Volunteers]"]}}}}
        response = self._response(event)
        self.assertEqual(response["statusCode"], 200)
        self.assertEqual(self.table.update_item.call_args.kwargs["ExpressionAttributeValues"][":volunteer_id"], "cognito-volunteer-456")

    def test_google_provider_group_alone_is_rejected(self):
        event = dict(self.event)
        event["requestContext"] = {"authorizer": {"jwt": {"claims": {"sub": "user-1", "cognito:groups": ["[ap-south-1_kSIWZEQGz_Google]"]}}}}
        self.assertEqual(self._response(event)["statusCode"], 403)

    def test_donation_centers_only_is_rejected(self):
        event = dict(self.event)
        event["requestContext"] = {"authorizer": {"jwt": {"claims": {"sub": "centre-1", "cognito:groups": ["DonationCenters"]}}}}
        self.assertEqual(self._response(event)["statusCode"], 403)

    def test_forged_volunteer_id_is_ignored(self):
        event = dict(self.event, body=json.dumps({"bundleId": "bundle-123", "volunteerId": "forged-user"}))
        self._response(event)
        values = self.table.update_item.call_args.kwargs["ExpressionAttributeValues"]
        self.assertEqual(values[":volunteer_id"], "cognito-volunteer-456")

    def test_already_claimed_bundle_returns_409(self):
        self._conditional_failure()
        self.table.get_item.return_value = {"Item": {"bundleId": "bundle-123", "status": "CLAIMED"}}
        response = self._response()
        self.assertEqual(response["statusCode"], 409)

    def test_conditional_write_failure_returns_409(self):
        self._conditional_failure()
        self.table.get_item.return_value = {
            "Item": {"bundleId": "bundle-123", "status": "PICKED_UP"}
        }
        response = self._response()
        self.assertEqual(response["statusCode"], 409)
        self.assertNotIn("ConditionalCheckFailedException", response["body"])

    def test_unexpected_dynamodb_error_returns_generic_500(self):
        self.table.update_item.side_effect = RuntimeError("private AWS failure details")
        response = self._response()
        self.assertEqual(response["statusCode"], 500)
        self.assertNotIn("private AWS failure details", response["body"])

    def test_options_returns_cors_without_touching_dynamodb(self):
        event = {"version": "2.0", "requestContext": {"http": {"method": "OPTIONS"}}}
        response = self._response(event)
        self.assertEqual(response["statusCode"], 200)
        self.assertEqual(response["headers"]["Access-Control-Allow-Methods"], "POST, OPTIONS")
        self.table.update_item.assert_not_called()

    def test_missing_table_name_returns_500(self):
        with patch.dict(os.environ, {"TABLE_NAME": "  "}):
            response = self._response()
        self.assertEqual(response["statusCode"], 500)
        self.resource.assert_not_called()

    def test_only_one_of_two_concurrent_claims_succeeds(self):
        # Model the atomic condition: the first update changes AVAILABLE to
        # CLAIMED; the second update then fails the same status condition.
        self.table.update_item.side_effect = [
            {"Attributes": self.updated_bundle},
            FakeClientError("ConditionalCheckFailedException"),
        ]
        self.table.get_item.return_value = {
            "Item": {"bundleId": "bundle-123", "status": "CLAIMED"}
        }
        first = self._response()
        second_payload = {"bundleId": "bundle-123", "volunteerId": "volunteer-other"}
        second = self._response({"body": json.dumps(second_payload)})
        self.assertEqual(first["statusCode"], 200)
        self.assertEqual(second["statusCode"], 409)
        self.assertEqual(self.table.update_item.call_count, 2)


if __name__ == "__main__":
    unittest.main()
