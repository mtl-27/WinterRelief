"""API Gateway HTTP API Lambda handler for advancing bundle delivery status."""

import base64
import binascii
import json
import logging
import os
from datetime import datetime, timezone
from decimal import Decimal

import boto3


logger = logging.getLogger()
logger.setLevel(logging.INFO)

AWS_REGION = "ap-south-1"
MAX_ID_LENGTH = 128
EXPECTED_STATUS = {"PICKED_UP": "CLAIMED", "DELIVERED": "PICKED_UP"}


class InvalidRequest(ValueError):
    """Raised when a request does not match the update schema."""


def _json_default(value):
    if isinstance(value, Decimal):
        if not value.is_finite():
            raise ValueError("Non-finite Decimal cannot be represented as JSON.")
        if value == value.to_integral_value():
            return int(value)
        return float(value)
    if isinstance(value, (set, frozenset)):
        return sorted(value)
    raise TypeError("Object of type " + type(value).__name__ + " is not JSON serializable")


def _response(status_code, payload):
    return {
        "statusCode": status_code,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
        },
        "body": json.dumps(payload, default=_json_default, allow_nan=False),
    }


def _http_method(event):
    method = event.get("httpMethod")
    if method:
        return method
    request_context = event.get("requestContext")
    if isinstance(request_context, dict):
        http = request_context.get("http")
        if isinstance(http, dict):
            return http.get("method")
    return None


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


def _validate(payload):
    required_fields = {"bundleId", "volunteerId", "status"}
    missing_fields = required_fields - set(payload)
    unexpected_fields = set(payload) - required_fields
    if missing_fields:
        raise InvalidRequest("Missing required field(s): " + ", ".join(sorted(missing_fields)))
    if unexpected_fields:
        raise InvalidRequest("Unexpected field(s): " + ", ".join(sorted(unexpected_fields)))

    for field in ("bundleId", "volunteerId"):
        value = payload[field]
        if not isinstance(value, str) or not value.strip():
            raise InvalidRequest(field + " must be a non-empty string.")
        if len(value) > MAX_ID_LENGTH:
            raise InvalidRequest(field + " must be no longer than 128 characters.")
        if any(ord(character) < 32 for character in value):
            raise InvalidRequest(field + " must not contain control characters.")

    status = payload["status"]
    if not isinstance(status, str) or status not in EXPECTED_STATUS:
        raise InvalidRequest("status must be PICKED_UP or DELIVERED.")


def _is_conditional_check_failure(exc):
    response = getattr(exc, "response", None)
    if not isinstance(response, dict):
        return False
    error = response.get("Error")
    return isinstance(error, dict) and error.get("Code") == "ConditionalCheckFailedException"


def lambda_handler(event, context):
    """Advance a bundle only when its owner and current state match."""
    if isinstance(event, dict) and _http_method(event) == "OPTIONS":
        return _response(200, {"message": "CORS preflight successful."})

    try:
        payload = _parse_body(event)
        _validate(payload)

        table_name = os.environ.get("TABLE_NAME", "")
        if not table_name.strip():
            logger.error("TABLE_NAME environment variable is missing or blank")
            return _response(500, {"error": "Internal server error"})

        bundle_id = payload["bundleId"].strip()
        volunteer_id = payload["volunteerId"].strip()
        new_status = payload["status"]
        required_status = EXPECTED_STATUS[new_status]
        updated_at = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        table = boto3.resource("dynamodb", region_name=AWS_REGION).Table(table_name.strip())

        try:
            result = table.update_item(
                Key={"bundleId": bundle_id},
                UpdateExpression="SET #bundle_status = :new_status, #updated_at = :updated_at",
                ConditionExpression="#bundle_status = :expected_status AND #claimed_by = :volunteer_id",
                ExpressionAttributeNames={
                    "#bundle_status": "status",
                    "#claimed_by": "claimedBy",
                    "#updated_at": "updatedAt",
                },
                ExpressionAttributeValues={
                    ":expected_status": required_status,
                    ":new_status": new_status,
                    ":volunteer_id": volunteer_id,
                    ":updated_at": updated_at,
                },
                ReturnValues="ALL_NEW",
            )
        except Exception as exc:
            if not _is_conditional_check_failure(exc):
                raise
            existing = table.get_item(
                Key={"bundleId": bundle_id},
                ConsistentRead=True,
            ).get("Item")
            if existing is None:
                return _response(404, {"error": "Bundle not found"})
            if existing.get("claimedBy") != volunteer_id:
                return _response(403, {"error": "You are not authorized to update this bundle"})
            return _response(409, {"error": "Bundle status has changed or transition is invalid"})

        bundle = result.get("Attributes", {})
        logger.info("Bundle %s status updated to %s by volunteer %s", bundle_id, new_status, volunteer_id)
        return _response(200, {"message": "Bundle status updated successfully.", "bundle": bundle})
    except InvalidRequest as exc:
        logger.info("Rejected update bundle status request: %s", exc)
        return _response(400, {"error": "Invalid request", "details": str(exc)})
    except Exception:
        logger.exception("Unexpected error while updating bundle status")
        return _response(500, {"error": "Internal server error"})


handler = lambda_handler
