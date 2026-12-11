from fastapi.testclient import TestClient
from app.main import app


client = TestClient(app)


def test_traceparent_and_request_id_propagation():
    tp = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"
    res = client.get("/", headers={"x-request-id": "req-py-123", "traceparent": tp})
    assert res.status_code == 200
    assert res.headers.get("x-request-id") == "req-py-123"
    assert res.headers.get("traceparent") == tp


def test_metrics_endpoint_outputs_prometheus_format():
    client.get("/api/v1/health")
    res = client.get("/metrics")
    assert res.status_code == 200
    assert "knowly_rag_service_requests_total" in res.text
    assert "knowly_rag_service_request_duration_seconds_count" in res.text

