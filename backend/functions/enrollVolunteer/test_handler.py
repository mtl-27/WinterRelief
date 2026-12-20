"""Unit tests for the enrollVolunteer Lambda."""

import json
import os
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
if "boto3" not in sys.modules:
    sys.modules["boto3"] = types.SimpleNamespace(client=MagicMock())
import handler


class EnrollVolunteerTests(unittest.TestCase):
    def setUp(self):
        self.event = {"version": "2.0", "requestContext": {"http": {"method": "POST"}, "authorizer": {"jwt": {"claims": {"sub": "sub-123", "cognito:username": "Google_user123"}}}}}
        self.client = MagicMock()
        self.client.admin_list_groups_for_user.return_value = {"Groups": []}
        self.client_factory = patch.object(handler.boto3, "client", return_value=self.client)
        self.client_factory.start()
        self.addCleanup(self.client_factory.stop)
        self.env = patch.dict(os.environ, {"USER_POOL_ID": "ap-south-1_example"})
        self.env.start()
        self.addCleanup(self.env.stop)

    def invoke(self, event=None):
        return handler.lambda_handler(self.event if event is None else event, None)

    def test_new_user_is_added_to_volunteers(self):
        response = self.invoke()
        self.assertEqual(response["statusCode"], 200)
        self.client.admin_add_user_to_group.assert_called_once_with(UserPoolId="ap-south-1_example", Username="Google_user123", GroupName="Volunteers")

    def test_existing_volunteer_is_idempotent(self):
        self.client.admin_list_groups_for_user.return_value = {"Groups": [{"GroupName": "Volunteers"}]}
        self.assertEqual(self.invoke()["statusCode"], 200)
        self.client.admin_add_user_to_group.assert_not_called()

    def test_donation_center_is_rejected(self):
        self.client.admin_list_groups_for_user.return_value = {"Groups": [{"GroupName": "DonationCenters"}]}
        self.assertEqual(self.invoke()["statusCode"], 403)
        self.client.admin_add_user_to_group.assert_not_called()

    def test_missing_claims_returns_401(self):
        response = self.invoke({"requestContext": {"http": {"method": "POST"}}})
        self.assertEqual(response["statusCode"], 401)
        self.client.admin_list_groups_for_user.assert_not_called()

    def test_cognito_failure_returns_generic_500(self):
        self.client.admin_list_groups_for_user.side_effect = RuntimeError("private failure")
        response = self.invoke()
        self.assertEqual(response["statusCode"], 500)
        self.assertNotIn("private failure", response["body"])


if __name__ == "__main__":
    unittest.main()
