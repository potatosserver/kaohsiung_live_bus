#!/usr/bin/env python3
"""
CORS Proxy Server for Kaohsiung iBus+ API
Forwards requests to https://citygpt.foxconn.com/data with proper headers
"""

import os
import json
import time
import logging
import threading
from flask import Flask, request, Response, jsonify
from flask_cors import CORS
import requests

app = Flask(__name__)
CORS(app, origins="*")  # Allow all origins for local development

# Configuration
UPSTREAM_BASE = "https://citygpt.foxconn.com/data"
IBUSPLUS_BASE = "https://ibusplus.tbkc.gov.tw"
SUBSCRIPTION_KEY = "676ec13f73aa4cdfbdffd6598189593b"
UPSTREAM_HEADERS = {
    "Ocp-Apim-Subscription-Key": SUBSCRIPTION_KEY,
    "Accept": "application/json",
    "X-Api-Version": "1",
    "Accept-Language": "zh-TW",
}

# Thread-safe guest JWT cache for ibusplus.tbkc.gov.tw/bsuper endpoints
TOKEN_REFRESH_MARGIN_SECONDS = 300  # Refresh 5 minutes before expiry (matches official iBus+)
_token_lock = threading.Lock()
_guest_token_cache = {
    "token": None,
    "expires_at": 0.0,
}

# Endpoints that should never be cached by browser/CDN
NO_CACHE_ENDPOINTS = {"estimated_arrivals", "realtime"}
SLIM_STRIP_KEYS = ("nearStations", "stationRoutes")

# API Endpoints mapping (only those used by official iBus+ frontend)
ENDPOINTS = {
    "routes": "/abfs/dal/v_stg_tdx_route",
    "stations": "/abfs/dal/v_stg_tdx_station",
    "stops": "/abfs/dal/v_stg_tdx_stop",
    "estimated_arrivals": "/abfs/dal/v_stg_tdx_estimatedtimeofarrival_pt1m",
    "realtime": "/abfs/dal/v_stg_tdx_realtimebyfrequency_pt1m",
    "shapes": "/abfs/dal/v_stg_tdx_shape",
    "alerts": "/abfs/dal/v_stg_tdx_alert",
    "operators": "/abfs/dal/v_stg_tdx_operator",
    "schedules": "/abfs/dal/v_stg_tdx_schedule",
    "fare": "/abfs/dal/v_stg_tdx_routefare",
    "news": "/abfs/dal/v_stg_tdx_news",
    "groups": "/abfs/dal/v_stg_ibus_routegrp",
    "gateway": "/abfs/dal/v_stg_ibus_gateway",
}

# Set up logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def build_upstream_url(endpoint: str, query_string: str = "") -> str:
    """Build the full upstream URL with query parameters."""
    path = ENDPOINTS.get(endpoint, endpoint)
    url = f"{UPSTREAM_BASE}{path}"
    if query_string:
        url += f"?{query_string}"
    return url


@app.route("/health")
def health_check():
    """Health check endpoint."""
    return jsonify({"status": "ok", "service": "kaohsiung-bus-cors-proxy"})


@app.route("/api/<endpoint>", methods=["GET", "POST", "OPTIONS"])
def proxy_api(endpoint: str):
    """Proxy endpoint for iBus+ API."""
    if request.method == "OPTIONS":
        return _build_cors_preflight_response()

    if endpoint not in ENDPOINTS:
        return jsonify({"error": f"Unknown endpoint: {endpoint}"}), 404

    # Get query parameters
    query_string = request.query_string.decode("utf-8")

    # Build upstream URL
    upstream_url = build_upstream_url(endpoint, query_string)
    logger.info(f"Proxying {request.method} {upstream_url}")

    try:
        # Prepare headers
        headers = dict(UPSTREAM_HEADERS)
        # Forward any additional headers from client (excluding host)
        for key, value in request.headers:
            if key.lower() not in ("host", "content-length", "content-type"):
                headers[key] = value

        # Make request to upstream
        if request.method == "GET":
            resp = requests.get(upstream_url, headers=headers, timeout=30)
        else:
            resp = requests.post(
                upstream_url,
                headers=headers,
                data=request.get_data(),
                timeout=30
            )

        # Return response
        response_headers = {
            "Content-Type": resp.headers.get("Content-Type", "application/json"),
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
        }
        if endpoint in NO_CACHE_ENDPOINTS:
            response_headers["Cache-Control"] = "no-store, no-cache, must-revalidate"

        return Response(
            resp.content,
            status=resp.status_code,
            headers=response_headers
        )

    except requests.exceptions.Timeout:
        logger.error(f"Timeout calling {upstream_url}")
        return jsonify({"error": "Upstream timeout"}), 504
    except requests.exceptions.RequestException as e:
        logger.error(f"Error calling {upstream_url}: {e}")
        return jsonify({"error": f"Upstream error: {str(e)}"}), 502


def _get_guest_token(force_refresh: bool = False) -> str:
    """Fetch and cache the iBus+ guest JWT from /bsuper/Token/Web."""
    now = time.time()
    with _token_lock:
        if (
            not force_refresh
            and _guest_token_cache["token"]
            and now < _guest_token_cache["expires_at"] - TOKEN_REFRESH_MARGIN_SECONDS
        ):
            return _guest_token_cache["token"]

        token_url = f"{IBUSPLUS_BASE}/bsuper/Token/Web"
        headers = {
            **UPSTREAM_HEADERS,
            "Content-Type": "application/json; charset=utf-8",
        }
        logger.info(f"Fetching iBus+ guest token from {token_url}")
        resp = requests.post(token_url, headers=headers, timeout=15)
        resp.raise_for_status()
        data = resp.json()

        token = data.get("access_token") if isinstance(data, dict) else data
        if not token:
            raise ValueError("Empty access_token in guest token response")

        raw_exp = data.get("expires_in") if isinstance(data, dict) else None
        expires_at = now + 1800.0  # Safe 30-minute fallback
        if raw_exp is not None:
            try:
                exp_val = float(raw_exp)
                if exp_val > 1e12:
                    expires_at = exp_val / 1000.0
                elif exp_val > 1e9:
                    expires_at = exp_val
                elif exp_val > 0:
                    expires_at = now + exp_val
            except (TypeError, ValueError):
                pass

        _guest_token_cache["token"] = token
        _guest_token_cache["expires_at"] = expires_at
        return token


def _slim_custom_estimate_payload(raw_bytes: bytes) -> bytes:
    """Strip heavy unused fields (nearStations, stationRoutes) to save ~80% bandwidth."""
    try:
        parsed = json.loads(raw_bytes)
    except (ValueError, TypeError):
        return raw_bytes

    data = parsed.get("data") if isinstance(parsed, dict) else None
    if not isinstance(data, list):
        return raw_bytes

    def strip_stop(item):
        if isinstance(item, dict):
            return {k: v for k, v in item.items() if k not in SLIM_STRIP_KEYS}
        return item

    slim_data = []
    for bucket in data:
        if isinstance(bucket, list):
            slim_data.append([strip_stop(stop) for stop in bucket])
        else:
            slim_data.append(strip_stop(bucket))

    parsed["data"] = slim_data
    return json.dumps(parsed, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def _call_custom_estimate_time(payload, extra_type: str, token: str):
    """Forward request to official iBus+ real-time CustomEstimateTime endpoint."""
    upstream_url = f"{IBUSPLUS_BASE}/bsuper/Extended/Dal/CustomEstimateTime"
    headers = {
        **UPSTREAM_HEADERS,
        "Content-Type": "application/json; charset=utf-8",
        "Authorization": f"Bearer {token}",
    }
    return requests.post(
        upstream_url,
        params={"extraType": extra_type},
        headers=headers,
        json=payload,
        timeout=30,
    )


@app.route("/api/custom_estimate_time", methods=["POST", "OPTIONS"])
def proxy_custom_estimate_time():
    """Proxy for official iBus+ real-time CustomEstimateTime API."""
    if request.method == "OPTIONS":
        return _build_cors_preflight_response()

    payload = request.get_json(silent=True)
    if not isinstance(payload, list) or len(payload) == 0:
        return jsonify({"error": "Request body must be a non-empty JSON array"}), 400

    extra_type = request.args.get("extraType", "All")
    slim = request.args.get("slim", "1") != "0"

    try:
        token = _get_guest_token(force_refresh=False)
        resp = _call_custom_estimate_time(payload, extra_type, token)

        # Retry once with a fresh guest token on 401 Unauthorized
        if resp.status_code == 401:
            logger.info("CustomEstimateTime returned 401; refreshing guest token and retrying")
            token = _get_guest_token(force_refresh=True)
            resp = _call_custom_estimate_time(payload, extra_type, token)

        content = resp.content
        if resp.status_code == 200 and slim:
            content = _slim_custom_estimate_payload(content)

        return Response(
            content,
            status=resp.status_code,
            headers={
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": "no-store, no-cache, must-revalidate",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type, Authorization",
            }
        )
    except requests.exceptions.Timeout:
        logger.error("Timeout calling CustomEstimateTime")
        return jsonify({"error": "Upstream timeout"}), 504
    except (requests.exceptions.RequestException, ValueError) as e:
        logger.error(f"Error calling CustomEstimateTime: {e}")
        return jsonify({"error": f"Upstream error: {str(e)}"}), 502


def _build_cors_preflight_response():
    """Build CORS preflight response."""
    response = Response()
    response.headers.add("Access-Control-Allow-Origin", "*")
    response.headers.add("Access-Control-Allow-Headers", "Content-Type,Authorization")
    response.headers.add("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
    return response


@app.route("/api/graphql", methods=["POST", "OPTIONS"])
def proxy_graphql():
    """Proxy for legacy GraphQL endpoint (ibus.tbkc.gov.tw)."""
    if request.method == "OPTIONS":
        return _build_cors_preflight_response()

    # Check if old GraphQL endpoint is still alive
    legacy_url = "https://ibus.tbkc.gov.tw/ibus/graphql"
    try:
        resp = requests.post(
            legacy_url,
            json=request.get_json(),
            headers={"Content-Type": "application/json", "Accept": "application/json"},
            timeout=30
        )
        return Response(
            resp.content,
            status=resp.status_code,
            headers={
                "Content-Type": "application/json",
                "Access-Control-Allow-Origin": "*",
            }
        )
    except requests.exceptions.RequestException as e:
        logger.warning(f"Legacy GraphQL endpoint failed: {e}")
        return jsonify({"error": "Legacy GraphQL endpoint unavailable"}), 503


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8082))
    logger.info(f"Starting CORS proxy server on port {port}")
    logger.info(f"Upstream base: {UPSTREAM_BASE}")
    logger.info(f"Available endpoints: {list(ENDPOINTS.keys())}")
    app.run(host="0.0.0.0", port=port, debug=True)