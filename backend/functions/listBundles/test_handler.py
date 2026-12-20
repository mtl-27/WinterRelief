"""Unit tests for the listBundles Lambda handler; all AWS calls are mocked."""

import json
import os
import sys
import types
import unittest
from decimal import Decimal
from pathlib import Path
from unittest.mock import MagicMock, patch


sys.path.insert(0, str(Path(__file__).resolve().parent))
if "boto3" not in sys.modules:
    sys.modules["boto3"] = types.SimpleNamespace(resource=MagicMock())
import handler


class ListBundlesHandlerTests(unittest.TestCase):
    def setUp(self):
        self.event = {
            "version": "2.0",
            "requestContext": {"http": {"method": "GET"}, "authorizer": {"jwt": {"claims": {"sub": "centre-1", "cognito:groups": ["DonationCenters"]}}}},
            "queryStringParameters": None,
        }
        self.table = MagicMock()
        self.table.scan.return_value = {"Items": [{"bundleId": "bundle-1", "centerId": "centre-1", "quantity": Decimal("3")}]}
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
        return handler.lambda_handler(self.event if event is None else event, None)

    def test_list_all_returns_json_bundles_and_count(self):
        response = self._invoke()
        self.assertEqual(response["statusCode"], 200)
        self.assertEqual(response["headers"]["Content-Type"], "application/json")
        self.assertEqual(response["headers"]["Access-Control-Allow-Origin"], "*")
        self.assertIn("OPTIONS", response["headers"]["Access-Control-Allow-Methods"])
        body = json.loads(response["body"])
        self.assertEqual(body, {"bundles": [{"bundleId": "bundle-1", "centerId": "centre-1", "quantity": 3}], "count": 1})
        self.resource.assert_called_once_with("dynamodb", region_name="ap-south-1")
        self.dynamodb.Table.assert_called_once_with("WinterRelief-Bundles")
        self.table.scan.assert_called_once_with()

    def test_status_filter_is_passed_to_dynamodb_scan(self):
        event = dict(self.event, queryStringParameters={"status": "AVAILABLE"})
        response = self._invoke(event)
        self.assertEqual(response["statusCode"], 200)
        self.table.scan.assert_called_once_with(
            FilterExpression="#bundle_status = :bundle_status",
            ExpressionAttributeNames={"#bundle_status": "status"},
            ExpressionAttributeValues={":bundle_status": "AVAILABLE"},
        )

    def test_scan_paginates_until_no_last_key(self):
        self.table.scan.side_effect = [
            {"Items": [{"bundleId": "one", "centerId": "centre-1"}], "LastEvaluatedKey": {"bundleId": "one"}},
            {"Items": [{"bundleId": "two", "centerId": "centre-1"}]},
        ]
        response = self._invoke()
        self.assertEqual(response["statusCode"], 200)
        self.assertEqual(json.loads(response["body"])["count"], 2)
        self.assertEqual(self.table.scan.call_count, 2)
        self.assertEqual(
            self.table.scan.call_args_list[1].kwargs,
            {"ExclusiveStartKey": {"bundleId": "one"}},
        )

    def test_options_returns_cors_response_without_scanning(self):
        event = {"version": "2.0", "requestContext": {"http": {"method": "OPTIONS"}}}
        response = self._invoke(event)
        self.assertEqual(response["statusCode"], 200)
        self.assertIn("Access-Control-Allow-Origin", response["headers"])
        self.table.scan.assert_not_called()

    def test_invalid_status_returns_400(self):
        event = dict(self.event, queryStringParameters={"status": "UNKNOWN"})
        response = self._invoke(event)
        self.assertEqual(response["statusCode"], 400)
        self.table.scan.assert_not_called()

    def test_malformed_event_returns_400(self):
        response = handler.lambda_handler([], None)
        self.assertEqual(response["statusCode"], 400)

    def test_missing_table_name_returns_generic_500(self):
        with patch.dict(os.environ, {"TABLE_NAME": "   "}):
            response = self._invoke()
        self.assertEqual(response["statusCode"], 500)
        self.resource.assert_not_called()

    def test_dynamodb_error_returns_generic_500(self):
        self.table.scan.side_effect = RuntimeError("private AWS failure details")
        response = self._invoke()
        self.assertEqual(response["statusCode"], 500)
        self.assertNotIn("private AWS failure details", response["body"])

    def test_centre_sees_only_own_bundles(self):
        self.table.scan.return_value = {"Items": [
            {"bundleId": "mine", "centerId": "centre-1"},
            {"bundleId": "other", "centerId": "centre-2"},
        ]}
        body = json.loads(self._invoke()["body"])
        self.assertEqual([b["bundleId"] for b in body["bundles"]], ["mine"])

    def test_volunteer_sees_available_and_own_claimed_bundles(self):
        event = dict(self.event)
        event["requestContext"] = {"http": {"method": "GET"}, "authorizer": {"jwt": {"claims": {"sub": "vol-1", "cognito:groups": ["Volunteers"]}}}}
        self.table.scan.return_value = {"Items": [
            {"bundleId": "available", "status": "AVAILABLE", "centerId": "centre-2"},
            {"bundleId": "mine", "status": "CLAIMED", "claimedBy": "vol-1"},
            {"bundleId": "theirs", "status": "CLAIMED", "claimedBy": "vol-2"},
        ]}
        body = json.loads(self._invoke(event)["body"])
        self.assertEqual({b["bundleId"] for b in body["bundles"]}, {"available", "mine"})

    def test_missing_claims_returns_401(self):
        event = {"version": "2.0", "requestContext": {"http": {"method": "GET"}}}
        self.assertEqual(self._invoke(event)["statusCode"], 401)

    def test_unrecognized_group_returns_403(self):
        event = dict(self.event)
        event["requestContext"] = {"http": {"method": "GET"}, "authorizer": {"jwt": {"claims": {"sub": "u-1", "cognito:groups": ["Other"]}}}}
        self.assertEqual(self._invoke(event)["statusCode"], 403)

    def test_standard_cognito_group_list_is_recognized(self):
        event = dict(self.event)
        event["requestContext"] = {"http": {"method": "GET"}, "authorizer": {"jwt": {"claims": {"sub": "vol-1", "cognito:groups": ["Volunteers"]}}}}
        self.table.scan.return_value = {"Items": [{"bundleId": "available", "status": "AVAILABLE"}]}
        self.assertEqual(self._invoke(event)["statusCode"], 200)

    def test_bracketed_provider_group_format_is_recognized(self):
        event = dict(self.event)
        event["requestContext"] = {"http": {"method": "GET"}, "authorizer": {"jwt": {"claims": {"sub": "vol-1", "cognito:groups": ["[ap-south-1_kSIWZEQGz_Google Volunteers]"]}}}}
        self.table.scan.return_value = {"Items": [{"bundleId": "available", "status": "AVAILABLE"}]}
        self.assertEqual(self._invoke(event)["statusCode"], 200)

    def test_google_provider_group_alone_is_forbidden(self):
        event = dict(self.event)
        event["requestContext"] = {"http": {"method": "GET"}, "authorizer": {"jwt": {"claims": {"sub": "user-1", "cognito:groups": ["[ap-south-1_kSIWZEQGz_Google]"]}}}}
        self.assertEqual(self._invoke(event)["statusCode"], 403)

    def test_forged_query_identity_does_not_change_centre_filter(self):
        event = dict(self.event, queryStringParameters={"centerId": "centre-2", "volunteerId": "u2"})
        self.table.scan.return_value = {"Items": [
            {"bundleId": "mine", "centerId": "centre-1"}, {"bundleId": "other", "centerId": "centre-2"}
        ]}
        body = json.loads(self._invoke(event)["body"])
        self.assertEqual([b["bundleId"] for b in body["bundles"]], ["mine"])


if __name__ == "__main__":
    unittest.main()
