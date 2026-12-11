import logging
import os
import re
import time
import uuid
from collections import defaultdict
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.api.v1.router import router as api_v1_router

logger = logging.getLogger("knowly.rag_service")

W3C_TRACEPARENT_RE = re.compile(r"^[\da-f]{2}-[\da-f]{32}-[\da-f]{16}-[\da-f]{2}$", re.IGNORECASE)

_request_counts: dict[tuple[str, str, str], int] = defaultdict(int)
_request_duration_sum: dict[tuple[str, str], float] = defaultdict(float)
_request_duration_count: dict[tuple[str, str], int] = defaultdict(int)


def _resolve_traceparent(raw: str | None) -> str:
    if raw and W3C_TRACEPARENT_RE.match(raw.strip()):
        return raw.strip().lower()
    trace_id = os.urandom(16).hex()
    span_id = os.urandom(8).hex()
    return f"00-{trace_id}-{span_id}-01"


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Python RAG Service for Knowly: Document Extraction, Chunking, and ChromaDB Vector Processing",
    docs_url="/docs",
    openapi_url="/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_id_and_timing_middleware(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
    traceparent = _resolve_traceparent(request.headers.get("traceparent"))
    start = time.perf_counter()
    response = await call_next(request)
    duration_sec = max(0.0, time.perf_counter() - start)
    duration_ms = round(duration_sec * 1000, 2)

    response.headers["X-Request-Id"] = request_id
    response.headers["traceparent"] = traceparent

    if request.url.path != "/metrics":
        _request_counts[(request.method, request.url.path, str(response.status_code))] += 1
        _request_duration_sum[(request.method, request.url.path)] += duration_sec
        _request_duration_count[(request.method, request.url.path)] += 1

    logger.info(
        "[%s | %s] %s %s -> %s (%.2fms)",
        request_id,
        traceparent.split("-")[1],
        request.method,
        request.url.path,
        response.status_code,
        duration_ms,
    )
    return response


app.include_router(api_v1_router, prefix=settings.API_V1_PREFIX)


@app.get("/metrics")
def prometheus_metrics():
    lines = [
        "# HELP knowly_rag_service_requests_total Total HTTP requests handled by Python RAG service",
        "# TYPE knowly_rag_service_requests_total counter",
    ]
    for (method, path, status), count in sorted(_request_counts.items()):
        lines.append(
            f'knowly_rag_service_requests_total{{method="{method}",path="{path}",status="{status}"}} {count}'
        )

    lines.extend([
        "# HELP knowly_rag_service_request_duration_seconds Request latency sum & count for Python RAG service",
        "# TYPE knowly_rag_service_request_duration_seconds summary",
    ])
    for (method, path), total_sum in sorted(_request_duration_sum.items()):
        total_cnt = _request_duration_count[(method, path)]
        lines.append(
            f'knowly_rag_service_request_duration_seconds_sum{{method="{method}",path="{path}"}} {total_sum:.6f}'
        )
        lines.append(
            f'knowly_rag_service_request_duration_seconds_count{{method="{method}",path="{path}"}} {total_cnt}'
        )

    return Response(content="\n".join(lines) + "\n", media_type="text/plain; version=0.0.4; charset=utf-8")


@app.get("/")
def root():
    return {
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "docs": "/docs",
        "api_v1": settings.API_V1_PREFIX,
    }
