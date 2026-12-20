"""Mocked unit tests for updateBundleStatus; no AWS calls are made."""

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


class UpdateBundleStatusTests(unittest.TestCase):
    def setUp(self):
        self.payload = {
            "bundleId": "bundle-123",
            "volunteerId": "volunteer-456",
            "status": "PICKED_UP",
        }
        self.event = {
            "version": "2.0",
            "requestContext": {"http": {"method": "PATCH"}, "authorizer": {"jwt": {"claims": {"sub": "cognito-volunteer-456", "cognito:groups": ["Volunteers"]}}}},
            "body": json.dumps(self.payload),
        }
        self.table = MagicMock()
        self.table.update_item.return_value = {
            "Attributes": {
                "bundleId": "bundle-123",
                "status": "PICKED_UP",
                "claimedBy": "cognito-volunteer-456",
                "updatedAt": "2026-12-18T00:00:00.000Z",
            }
        }
        self.dynamodb = MagicMock()
        self.dynamodb.Table.return_value = self.table
        self.resource = MagicMock(return_value=self.dynamodb)
        self.resource_patch = patch.object(handler.boto3, "resource", self.resource)
        self.resource_patch.start()
        self.addCleanup(self.resource_patch.stop)
        self.env_patch = patch.dict(os.environ, {"TABLE_NAME": "WinterRelief-Bundles"})
        self.env_patch.start()
        self.addCleanup(self.env_patch.stop)

    def _invoke(self, event=None):
        selected = self.event if event is None else event
        if isinstance(selected, dict) and "requestContext" not in selected:
            selected = dict(selected, requestContext=self.event["requestContext"])
        return handler.lambda_handler(selected, None)

    def _conditional_failure(self):
        self.table.update_item.side_effect = FakeClientError("ConditionalCheckFailedException")

    def _existing_bundle(self, status="CLAIMED", claimed_by="cognito-volunteer-456"):
        self.table.get_item.return_value = {
            "Item": {"bundleId": "bundle-123", "status": status, "claimedBy": claimed_by}
        }

    def test_successful_claimed_to_picked_up_transition(self):
        response = self._invoke()
        self.assertEqual(response["statusCode"], 200)
        body = json.loads(response["body"])
        self.assertEqual(body["bundle"]["status"], "PICKED_UP")
        values = self.table.update_item.call_args.kwargs["ExpressionAttributeValues"]
        self.assertEqual(values[":expected_status"], "CLAIMED")
        self.assertEqual(values[":new_status"], "PICKED_UP")
        self.assertEqual(values[":volunteer_id"], "cognito-volunteer-456")
        self.assertTrue(values[":updated_at"].endswith("Z"))

    def test_successful_picked_up_to_delivered_transition(self):
        payload = dict(self.payload, status="DELIVERED")
        self.table.update_item.return_value = {
            "Attributes": {"bundleId": "bundle-123", "status": "DELIVERED"}
        }
        response = self._invoke({"body": json.dumps(payload)})
        self.assertEqual(response["statusCode"], 200)
        values = self.table.update_item.call_args.kwargs["ExpressionAttributeValues"]
        self.assertEqual(values[":expected_status"], "PICKED_UP")
        self.assertEqual(values[":new_status"], "DELIVERED")

    def test_condition_checks_status_and_owner(self):
        self._invoke()
        kwargs = self.table.update_item.call_args.kwargs
        self.assertIn("#bundle_status = :expected_status", kwargs["ConditionExpression"])
        self.assertIn("#claimed_by = :volunteer_id", kwargs["ConditionExpression"])
        self.assertEqual(kwargs["ReturnValues"], "ALL_NEW")

    def test_missing_bundle_id_returns_400(self):
        payload = {"volunteerId": "volunteer-456", "status": "PICKED_UP"}
        response = self._invoke({"body": json.dumps(payload)})
        self.assertEqual(response["statusCode"], 400)
        self.table.update_item.assert_not_called()

    def test_volunteer_id_is_not_required(self):
        payload = {"bundleId": "bundle-123", "status": "PICKED_UP"}
        response = self._invoke({"body": json.dumps(payload)})
        self.assertEqual(response["statusCode"], 200)

    def test_invalid_status_returns_400(self):
        payload = dict(self.payload, status="CLAIMED")
        response = self._invoke({"body": json.dumps(payload)})
        self.assertEqual(response["statusCode"], 400)
        self.table.update_item.assert_not_called()

    def test_malformed_json_returns_400(self):
        response = self._invoke({"body": "{"})
        self.assertEqual(response["statusCode"], 400)

    def test_malformed_event_returns_400(self):
        response = handler.lambda_handler([], None)
        self.assertEqual(response["statusCode"], 400)

    def test_bundle_not_found_returns_404(self):
        self._conditional_failure()
        self.table.get_item.return_value = {}
        response = self._invoke()
        self.assertEqual(response["statusCode"], 404)
        self.table.get_item.assert_called_once_with(
            Key={"bundleId": "bundle-123"}, ConsistentRead=True
        )

    def test_missing_claims_returns_401(self):
        response = handler.lambda_handler({"requestContext": {"http": {"method": "PATCH"}}, "body": json.dumps(self.payload)}, None)
        self.assertEqual(response["statusCode"], 401)
        self.table.update_item.assert_not_called()

    def test_donation_centers_user_is_rejected(self):
        event = dict(self.event)
        event["requestContext"] = {"http": {"method": "PATCH"}, "authorizer": {"jwt": {"claims": {"sub": "center-1", "cognito:groups": ["DonationCenters"]}}}}
        response = self._invoke(event)
        self.assertEqual(response["statusCode"], 403)
        self.table.update_item.assert_not_called()

    def test_forged_volunteer_id_is_ignored(self):
        payload = dict(self.payload, volunteerId="forged-user")
        self._invoke({"body": json.dumps(payload)})
        values = self.table.update_item.call_args.kwargs["ExpressionAttributeValues"]
        self.assertEqual(values[":volunteer_id"], "cognito-volunteer-456")

    def test_volunteer_ownership_mismatch_returns_403(self):
        self._conditional_failure()
        self._existing_bundle(claimed_by="another-volunteer")
        response = self._invoke()
        self.assertEqual(response["statusCode"], 403)

    def test_invalid_current_status_returns_409(self):
        self._conditional_failure()
        self._existing_bundle(status="AVAILABLE")
        response = self._invoke()
        self.assertEqual(response["statusCode"], 409)

    def test_conditional_update_failure_returns_conflict(self):
        self._conditional_failure()
        self._existing_bundle(status="DELIVERED")
        response = self._invoke()
        self.assertEqual(response["statusCode"], 409)
        self.assertNotIn("ConditionalCheckFailedException", response["body"])

    def test_concurrent_status_updates_only_allow_one_transition(self):
        # Both requests target CLAIMED -> PICKED_UP. The first conditional
        # update wins; the second observes the moved status and receives 409.
        self.table.update_item.side_effect = [
            {"Attributes": {"bundleId": "bundle-123", "status": "PICKED_UP"}},
            FakeClientError("ConditionalCheckFailedException"),
        ]
        self._existing_bundle(status="PICKED_UP")
        first = self._invoke()
        second = self._invoke()
        self.assertEqual(first["statusCode"], 200)
        self.assertEqual(second["statusCode"], 409)
        self.assertEqual(self.table.update_item.call_count, 2)

    def test_missing_table_name_returns_500(self):
        with patch.dict(os.environ, {"TABLE_NAME": "  "}):
            response = self._invoke()
        self.assertEqual(response["statusCode"], 500)
        self.resource.assert_not_called()

    def test_unexpected_dynamodb_error_returns_generic_500(self):
        self.table.update_item.side_effect = RuntimeError("private AWS failure details")
        response = self._invoke()
        self.assertEqual(response["statusCode"], 500)
        self.assertNotIn("private AWS failure details", response["body"])

    def test_options_returns_cors_response(self):
        event = {"version": "2.0", "requestContext": {"http": {"method": "OPTIONS"}}}
        response = self._invoke(event)
        self.assertEqual(response["statusCode"], 200)
        self.assertEqual(response["headers"]["Access-Control-Allow-Methods"], "PATCH, OPTIONS")
        self.table.update_item.assert_not_called()

    def test_bracketed_provider_group_is_allowed(self):
        event = dict(self.event)
        event["requestContext"] = {"http": {"method": "PATCH"}, "authorizer": {"jwt": {"claims": {"sub": "cognito-volunteer-456", "cognito:groups": ["[ap-south-1_kSIWZEQGz_Google Volunteers]"]}}}}
        self.assertEqual(self._invoke(event)["statusCode"], 200)

    def test_google_only_group_is_forbidden(self):
        event = dict(self.event)
        event["requestContext"] = {"http": {"method": "PATCH"}, "authorizer": {"jwt": {"claims": {"sub": "u-1", "cognito:groups": ["[ap-south-1_kSIWZEQGz_Google]"]}}}}
        self.assertEqual(self._invoke(event)["statusCode"], 403)

    def test_post_method_is_rejected(self):
        event = dict(self.event)
        event["requestContext"] = dict(event["requestContext"], http={"method": "POST"})
        response = self._invoke(event)
        self.assertEqual(response["statusCode"], 405)


if __name__ == "__main__":
    unittest.main()
