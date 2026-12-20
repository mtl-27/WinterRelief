"""Unit tests for the createBundle Lambda handler."""

import base64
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


class CreateBundleHandlerTests(unittest.TestCase):
    def setUp(self):
        self.payload = {
            "centerId": "Northside Community Centre",
            "items": [{"title": "Warm layers for families", "category": "Warm Clothes"}],
            "quantity": 24,
            "location": {
                "address": "18 Willow Lane, Northside",
                "instructions": "Ask for Maya at the front desk.",
            },
        }
        self.event = {"version": "2.0", "requestContext": {"authorizer": {"jwt": {"claims": {"sub": "cognito-centre-123", "cognito:groups": ["DonationCenters"]}}}}, "body": json.dumps(self.payload)}
        self.resource = MagicMock()
        self.table = self.resource.Table.return_value
        self.resource.Table.return_value = self.table
        self.env = patch.dict(os.environ, {"TABLE_NAME": "WinterRelief-Bundles"})
        self.env.start()
        self.addCleanup(self.env.stop)
        self.aws_resource = MagicMock(return_value=self.resource)
        self.aws = patch.object(handler.boto3, "resource", self.aws_resource)
        self.aws.start()
        self.addCleanup(self.aws.stop)

    _USE_DEFAULT_EVENT = object()

    def _invoke(self, event=_USE_DEFAULT_EVENT):
        selected_event = self.event if event is self._USE_DEFAULT_EVENT else event
        if isinstance(selected_event, dict) and "requestContext" not in selected_event:
            selected_event = dict(selected_event, requestContext=self.event["requestContext"])
        return handler.lambda_handler(selected_event, None)

    def test_valid_request_returns_201_and_writes_record(self):
        response = self._invoke()
        self.assertEqual(response["statusCode"], 201)
        self.assertEqual(response["headers"]["Content-Type"], "application/json")
        self.assertEqual(response["headers"]["Access-Control-Allow-Origin"], "*")
        body = json.loads(response["body"])
        bundle = body["bundle"]
        self.assertEqual(bundle["status"], "AVAILABLE")
        self.assertEqual(bundle["centerId"], "cognito-centre-123")
        self.assertEqual(bundle["claimedBy"], "")
        self.assertRegex(bundle["bundleId"], r"^[0-9a-f-]{36}$")
        self.assertTrue(bundle["createdAt"].endswith("Z"))
        self.assertEqual(bundle["createdAt"], bundle["updatedAt"])
        self.aws_resource.assert_called_once_with("dynamodb", region_name="ap-south-1")
        self.table.put_item.assert_called_once_with(Item=bundle)

    def test_valid_base64_json_body(self):
        encoded = base64.b64encode(json.dumps(self.payload).encode("utf-8")).decode("ascii")
        response = self._invoke(dict(self.event, body=encoded, isBase64Encoded=True))
        self.assertEqual(response["statusCode"], 201)

    def test_malformed_json_returns_400(self):
        response = self._invoke({"body": "{"})
        self.assertEqual(response["statusCode"], 400)

    def test_malformed_base64_and_invalid_utf8_return_400(self):
        malformed = self._invoke({"body": "%%%", "isBase64Encoded": True})
        invalid_utf8 = self._invoke({"body": "/w==", "isBase64Encoded": True})
        self.assertEqual(malformed["statusCode"], 400)
        self.assertEqual(invalid_utf8["statusCode"], 400)

    def test_invalid_quantities_return_400(self):
        for quantity in ("2", 2.5, 0, -1, True):
            with self.subTest(quantity=quantity):
                payload = dict(self.payload, quantity=quantity)
                response = self._invoke({"body": json.dumps(payload)})
                self.assertEqual(response["statusCode"], 400)

    def test_center_id_is_not_required(self):
        payload = dict(self.payload)
        del payload["centerId"]
        response = self._invoke({"body": json.dumps(payload)})
        self.assertEqual(response["statusCode"], 201)

    def test_malformed_events_return_400(self):
        for event in (None, [], "not an event", {}):
            with self.subTest(event=event):
                response = self._invoke(event)
                self.assertEqual(response["statusCode"], 400 if event == {} else 401)

    def test_missing_claims_returns_401(self):
        response = handler.lambda_handler({"body": json.dumps(self.payload)}, None)
        self.assertEqual(response["statusCode"], 401)

    def test_volunteer_is_rejected_with_403(self):
        event = dict(self.event)
        event["requestContext"] = {"authorizer": {"jwt": {"claims": {"sub": "volunteer-1", "cognito:groups": ["Volunteers"]}}}}
        response = self._invoke(event)
        self.assertEqual(response["statusCode"], 403)

    def test_standard_donation_centers_group_is_allowed(self):
        response = self._invoke()
        self.assertEqual(response["statusCode"], 201)

    def test_bracketed_google_provider_group_format_is_allowed(self):
        event = dict(self.event)
        event["requestContext"] = {"authorizer": {"jwt": {"claims": {"sub": "centre-authenticated", "cognito:groups": ["[ap-south-1_kSIWZEQGz_Google DonationCenters]"]}}}}
        response = self._invoke(event)
        self.assertEqual(response["statusCode"], 201)
        self.assertEqual(json.loads(response["body"])["bundle"]["centerId"], "centre-authenticated")

    def test_google_provider_group_alone_is_forbidden(self):
        event = dict(self.event)
        event["requestContext"] = {"authorizer": {"jwt": {"claims": {"sub": "user-1", "cognito:groups": ["[ap-south-1_kSIWZEQGz_Google]"]}}}}
        self.assertEqual(self._invoke(event)["statusCode"], 403)

    def test_volunteer_group_alone_is_forbidden(self):
        self.assertEqual(self._invoke().get("statusCode"), 201)  # DonationCenters fixture remains valid.
        event = dict(self.event)
        event["requestContext"] = {"authorizer": {"jwt": {"claims": {"sub": "volunteer-1", "cognito:groups": ["Volunteers"]}}}}
        self.assertEqual(self._invoke(event)["statusCode"], 403)

    def test_forged_center_id_is_ignored(self):
        payload = dict(self.payload, centerId="forged-center")
        response = self._invoke(dict(self.event, body=json.dumps(payload)))
        self.assertEqual(json.loads(response["body"])["bundle"]["centerId"], "cognito-centre-123")

    def test_dynamodb_failure_returns_generic_500(self):
        self.table.put_item.side_effect = RuntimeError("private AWS failure details")
        response = self._invoke()
        self.assertEqual(response["statusCode"], 500)
        self.assertNotIn("private AWS failure details", response["body"])

    def test_float_or_unsupported_nested_values_return_400(self):
        payload = dict(self.payload)
        payload["location"] = {"address": "18 Willow Lane, Northside", "extra": 1.25}
        response = self._invoke({"body": json.dumps(payload)})
        self.assertEqual(response["statusCode"], 400)


if __name__ == "__main__":
    unittest.main()
