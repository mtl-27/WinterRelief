"""API Gateway HTTP API Lambda handler for listing WinterRelief bundles."""

import json
import logging
import os
from decimal import Decimal

import boto3


logger = logging.getLogger()
logger.setLevel(logging.INFO)

AWS_REGION = "ap-south-1"
VALID_STATUSES = {"AVAILABLE", "CLAIMED", "PICKED_UP", "DELIVERED"}


class InvalidRequest(ValueError):
    """Raised when an API Gateway event contains invalid query parameters."""


def _json_default(value):
    """Convert DynamoDB numeric and set values into JSON-compatible values."""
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
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
        },
        "body": json.dumps(payload, default=_json_default, allow_nan=False),
    }


def _http_method(event):
    """Read the method from HTTP API v2, while tolerating REST API v1 events."""
    method = event.get("httpMethod")
    if method:
        return method
    request_context = event.get("requestContext")
    if isinstance(request_context, dict):
        http = request_context.get("http")
        if isinstance(http, dict):
            return http.get("method")
    return None


def _status_filter(event):
    query = event.get("queryStringParameters") or {}
    if not isinstance(query, dict):
        raise InvalidRequest("queryStringParameters must be an object.")
    status = query.get("status")
    if status is None:
        return None
    if not isinstance(status, str) or status not in VALID_STATUSES:
        raise InvalidRequest(
            "status must be one of: " + ", ".join(sorted(VALID_STATUSES)) + "."
        )
    return status


def _scan_all(table, status=None):
    """Read every scan page, applying an optional DynamoDB status filter."""
    scan_kwargs = {}
    if status is not None:
        scan_kwargs.update(
            FilterExpression="#bundle_status = :bundle_status",
            ExpressionAttributeNames={"#bundle_status": "status"},
            ExpressionAttributeValues={":bundle_status": status},
        )

    bundles = []
    while True:
        page = table.scan(**scan_kwargs)
        bundles.extend(page.get("Items", []))
        last_key = page.get("LastEvaluatedKey")
        if not last_key:
            break
        scan_kwargs["ExclusiveStartKey"] = last_key
    return bundles


def lambda_handler(event, context):
    """List bundles, optionally filtered by lifecycle status."""
    try:
        if not isinstance(event, dict):
            raise InvalidRequest("API Gateway event must be an object.")
        if _http_method(event) == "OPTIONS":
            return _response(200, {"message": "CORS preflight successful."})

        status = _status_filter(event)
        table_name = os.environ.get("TABLE_NAME", "")
        if not table_name.strip():
            logger.error("TABLE_NAME environment variable is missing or blank")
            return _response(500, {"error": "Internal server error"})

        dynamodb = boto3.resource("dynamodb", region_name=AWS_REGION)
        table = dynamodb.Table(table_name.strip())
        bundles = _scan_all(table, status)
        logger.info("Listed %d bundles%s", len(bundles), " with status " + status if status else "")
        return _response(200, {"bundles": bundles, "count": len(bundles)})
    except InvalidRequest as exc:
        logger.info("Rejected list bundles request: %s", exc)
        return _response(400, {"error": "Invalid request", "details": str(exc)})
    except Exception:
        logger.exception("Unexpected error while listing bundles")
        return _response(500, {"error": "Internal server error"})


handler = lambda_handler
