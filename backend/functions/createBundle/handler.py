"""API Gateway Lambda handler for creating a WinterRelief bundle."""

import base64
import binascii
import json
import logging
import os
import re
from datetime import datetime, timezone
from uuid import uuid4

import boto3


logger = logging.getLogger()
logger.setLevel(logging.INFO)

AWS_REGION = "ap-south-1"
_ITEM_FIELDS = {"title", "category"}
_LOCATION_FIELDS = {"address", "instructions"}
_CATEGORIES = {"Blankets", "Jackets", "Warm Clothes"}


class InvalidRequest(ValueError):
    """Raised when a client request does not match the create schema."""


class MissingClaims(Exception):
    """Raised when API Gateway did not provide verified JWT claims."""


class Forbidden(Exception):
    """Raised when the authenticated user lacks the required application role."""


def _authenticated_center_id(event):
    try:
        claims = event["requestContext"]["authorizer"]["jwt"]["claims"]
    except (KeyError, TypeError):
        raise MissingClaims
    if not isinstance(claims, dict) or not isinstance(claims.get("sub"), str) or not claims["sub"].strip():
        raise MissingClaims
    groups = claims.get("cognito:groups", [])
    if isinstance(groups, str):
        try:
            groups = json.loads(groups)
        except (TypeError, ValueError):
            groups = [groups]
    if not isinstance(groups, list) or not all(isinstance(group, str) for group in groups):
        raise Forbidden
    role_tokens = set()
    for group in groups:
        role_tokens.update(re.findall(r"[A-Za-z]+", group))
    if "DonationCenters" not in role_tokens:
        raise Forbidden
    return claims["sub"].strip()


def _response(status_code, payload):
    return {
        "statusCode": status_code,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
        },
        "body": json.dumps(payload, allow_nan=False),
    }


def _parse_body(event):
    if not isinstance(event, dict):
        raise InvalidRequest("API Gateway event must be an object.")

    body = event.get("body")
    if not isinstance(body, str):
        raise InvalidRequest("Request body must be a JSON string.")

    if event.get("isBase64Encoded") is True:
        try:
            body = base64.b64decode(body, validate=True).decode("utf-8")
        except (binascii.Error, ValueError, UnicodeDecodeError) as exc:
            raise InvalidRequest("Request body must be valid base64-encoded UTF-8 JSON.") from exc
    elif event.get("isBase64Encoded", False) not in (False, None):
        raise InvalidRequest("isBase64Encoded must be a boolean.")

    try:
        payload = json.loads(body, parse_constant=_reject_json_constant)
    except (json.JSONDecodeError, ValueError) as exc:
        raise InvalidRequest("Request body must contain valid JSON.") from exc
    if not isinstance(payload, dict):
        raise InvalidRequest("Request body must be a JSON object.")
    return payload


def _reject_json_constant(value):
    raise ValueError("Non-standard JSON numeric value: " + value)


def _check_string(value, label, minimum=1, maximum=None):
    if not isinstance(value, str):
        raise InvalidRequest(label + " must be a string.")
    if not value.strip() or len(value.strip()) < minimum:
        raise InvalidRequest(label + " must be a non-empty string of at least " + str(minimum) + " character(s).")
    if maximum is not None and len(value) > maximum:
        raise InvalidRequest(label + " must be no longer than " + str(maximum) + " characters.")


def _validate_finite_dynamodb_value(value, path):
    """Reject floats and unsupported nested values before boto3 serialization."""
    if value is None or isinstance(value, (str, bool, int)):
        return
    if isinstance(value, float):
        raise InvalidRequest(path + " must not contain floating-point numbers.")
    if isinstance(value, list):
        for index, item in enumerate(value):
            _validate_finite_dynamodb_value(item, path + "[" + str(index) + "]")
        return
    if isinstance(value, dict):
        for key, nested in value.items():
            if not isinstance(key, str) or not key:
                raise InvalidRequest(path + " object keys must be non-empty strings.")
            _validate_finite_dynamodb_value(nested, path + "." + key)
        return
    raise InvalidRequest(path + " contains an unsupported data type.")


def _validate(payload):
    expected_fields = {"items", "quantity", "location"}
    allowed_fields = expected_fields | {"centerId"}  # Legacy field is ignored; identity comes from JWT.
    unexpected_fields = set(payload) - allowed_fields
    if unexpected_fields:
        raise InvalidRequest("Unexpected request field(s): " + ", ".join(sorted(unexpected_fields)))
    missing_fields = expected_fields - set(payload)
    if missing_fields:
        raise InvalidRequest("Missing required field(s): " + ", ".join(sorted(missing_fields)))

    quantity = payload["quantity"]
    if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity <= 0 or quantity > 5000:
        raise InvalidRequest("quantity must be a positive integer no greater than 5000.")

    items = payload["items"]
    if not isinstance(items, list) or not items:
        raise InvalidRequest("items must be a non-empty array.")
    for index, item in enumerate(items):
        if not isinstance(item, dict):
            raise InvalidRequest("items[" + str(index) + "] must be an object.")
        if set(item) != _ITEM_FIELDS:
            raise InvalidRequest("Each item must contain exactly title and category.")
        _check_string(item["title"], "items[" + str(index) + "].title", minimum=3, maximum=70)
        _check_string(item["category"], "items[" + str(index) + "].category", maximum=40)
        if item["category"] not in _CATEGORIES:
            raise InvalidRequest("items[" + str(index) + "].category is not a supported category.")

    location = payload["location"]
    if not isinstance(location, dict) or set(location) - _LOCATION_FIELDS or "address" not in location:
        raise InvalidRequest("location must contain address and may contain instructions only.")
    _check_string(location["address"], "location.address", minimum=8, maximum=200)
    if "instructions" in location:
        instructions = location["instructions"]
        if not isinstance(instructions, str) or len(instructions) > 300:
            raise InvalidRequest("location.instructions must be a string no longer than 300 characters.")

    safe_payload = {key: value for key, value in payload.items() if key != "centerId"}
    _validate_finite_dynamodb_value(safe_payload, "request")


def lambda_handler(event, context):
    """Create a bundle record from an API Gateway proxy request."""
    if isinstance(event, dict) and event.get("httpMethod") == "OPTIONS":
        return _response(200, {"message": "CORS preflight successful."})

    try:
        center_id = _authenticated_center_id(event)
        payload = _parse_body(event)
        _validate(payload)

        table_name = os.environ.get("TABLE_NAME", "")
        if not table_name.strip():
            raise RuntimeError("TABLE_NAME environment variable is not configured.")

        now = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        bundle = {
            "bundleId": str(uuid4()),
            "centerId": center_id,
            "items": payload["items"],
            "quantity": payload["quantity"],
            "location": payload["location"],
            "status": "AVAILABLE",
            "claimedBy": "",
            "createdAt": now,
            "updatedAt": now,
        }

        dynamodb = boto3.resource("dynamodb", region_name=AWS_REGION)
        dynamodb.Table(table_name.strip()).put_item(Item=bundle)

        logger.info("Created bundle %s", bundle["bundleId"])
        return _response(201, {"message": "Bundle created successfully.", "bundle": bundle})
    except MissingClaims:
        return _response(401, {"error": "Authentication required"})
    except Forbidden:
        return _response(403, {"error": "Donation centre access required"})
    except InvalidRequest as exc:
        logger.info("Rejected create bundle request: %s", exc)
        return _response(400, {"error": "Invalid request", "details": str(exc)})
    except Exception:
        logger.exception("Unexpected error while creating bundle")
        return _response(500, {"error": "Internal server error"})


handler = lambda_handler
