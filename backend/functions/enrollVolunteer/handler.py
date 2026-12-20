"""Enroll an authenticated Cognito user in the Volunteers group only."""

import json
import logging
import os

import boto3

logger = logging.getLogger()
logger.setLevel(logging.INFO)

AWS_REGION = "ap-south-1"
VOLUNTEER_GROUP = "Volunteers"


class MissingClaims(Exception):
    pass


class Forbidden(Exception):
    pass


def _response(status, payload):
    return {
        "statusCode": status,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
        },
        "body": json.dumps(payload),
    }


def _identity(event):
    try:
        claims = event["requestContext"]["authorizer"]["jwt"]["claims"]
    except (KeyError, TypeError):
        raise MissingClaims
    if not isinstance(claims, dict):
        raise MissingClaims
    subject = claims.get("sub")
    username = claims.get("cognito:username")
    if not isinstance(subject, str) or not subject.strip() or not isinstance(username, str) or not username.strip():
        raise MissingClaims
    return subject.strip(), username.strip()


def _groups(client, pool_id, username):
    groups = []
    token = None
    while True:
        request = {"UserPoolId": pool_id, "Username": username, "Limit": 60}
        if token:
            request["NextToken"] = token
        result = client.admin_list_groups_for_user(**request)
        groups.extend(group.get("GroupName") for group in result.get("Groups", []))
        token = result.get("NextToken")
        if not token:
            return set(groups)


def lambda_handler(event, context):
    if isinstance(event, dict) and event.get("requestContext", {}).get("http", {}).get("method") == "OPTIONS":
        return _response(200, {"message": "CORS preflight successful."})
    try:
        if not isinstance(event, dict):
            raise MissingClaims
        subject, username = _identity(event)
        pool_id = os.environ.get("USER_POOL_ID", "").strip()
        if not pool_id:
            logger.error("USER_POOL_ID environment variable is missing or blank")
            return _response(500, {"error": "Internal server error"})

        client = boto3.client("cognito-idp", region_name=AWS_REGION)
        groups = _groups(client, pool_id, username)
        if "DonationCenters" in groups:
            return _response(403, {"error": "Donation centre accounts cannot enroll as volunteers"})
        if VOLUNTEER_GROUP in groups:
            return _response(200, {"message": "Volunteer enrollment already active", "enrolled": True})

        client.admin_add_user_to_group(
            UserPoolId=pool_id,
            Username=username,
            GroupName=VOLUNTEER_GROUP,
        )
        logger.info("Enrolled authenticated subject %s in Volunteers", subject)
        return _response(200, {"message": "Volunteer enrollment successful", "enrolled": True})
    except MissingClaims:
        return _response(401, {"error": "Authentication required"})
    except Forbidden:
        return _response(403, {"error": "Volunteer enrollment is not permitted"})
    except Exception:
        logger.exception("Unexpected error while enrolling volunteer")
        return _response(500, {"error": "Internal server error"})


handler = lambda_handler
