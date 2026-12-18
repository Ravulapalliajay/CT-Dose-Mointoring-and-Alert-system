import json
import statistics
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from django.core.management.base import BaseCommand
from django.test import Client
from rest_framework_simplejwt.tokens import RefreshToken
from accounts.models import User


class Command(BaseCommand):
    help = "Run an authentic multi-endpoint concurrent load benchmark against CT Dose APIs."

    def add_arguments(self, parser):
        parser.add_argument(
            "--requests",
            type=int,
            default=120,
            help="Total requests across endpoints (default: 120).",
        )
        parser.add_argument(
            "--concurrency",
            type=int,
            default=6,
            help="Concurrent worker threads for read endpoints (default: 6).",
        )
        parser.add_argument(
            "--json-out",
            type=str,
            default="",
            help="Optional path to write JSON benchmark metrics.",
        )

    def handle(self, *args, **options):
        total_requests = max(10, options["requests"])
        concurrency = max(1, min(16, options["concurrency"]))
        json_out = options["json_out"]

        user = (
            User.objects.filter(role=User.Role.ADMIN, is_active=True).first()
            or User.objects.filter(is_active=True).first()
        )
        if not user:
            self.stderr.write(
                self.style.ERROR("No active user found. Run seed_demo_data first.")
            )
            return

        access_token = str(RefreshToken.for_user(user).access_token)
        endpoints = [
            "/api/health/",
            "/api/patients/",
            "/api/scans/",
            "/api/dose/analytics/",
            "/api/dose/vatrack-analytics/",
            "/api/alerts/",
            "/api/qr/dashboard/",
        ]

        def execute_one(idx: int):
            endpoint = endpoints[idx % len(endpoints)]
            client = Client(HTTP_AUTHORIZATION=f"Bearer {access_token}", HTTP_HOST="localhost")
            t0 = time.perf_counter()
            response = client.get(endpoint)
            ms = (time.perf_counter() - t0) * 1000.0
            return endpoint, response.status_code, ms

        results = []
        started = time.perf_counter()
        with ThreadPoolExecutor(max_workers=concurrency) as pool:
            futures = [pool.submit(execute_one, i) for i in range(total_requests)]
            for fut in as_completed(futures):
                results.append(fut.result())
        total_duration_s = time.perf_counter() - started

        latencies = sorted(r[2] for r in results)
        success_count = sum(1 for r in results if r[1] == 200)
        error_count = total_requests - success_count
        p50 = latencies[int(len(latencies) * 0.50)]
        p95 = latencies[min(len(latencies) - 1, int(len(latencies) * 0.95))]
        summary = {
            "total_requests": total_requests,
            "concurrency": concurrency,
            "success_count": success_count,
            "error_count": error_count,
            "error_rate_percent": round((error_count / total_requests) * 100.0, 2),
            "duration_seconds": round(total_duration_s, 3),
            "throughput_rps": round(total_requests / total_duration_s, 2)
            if total_duration_s > 0
            else 0.0,
            "latency_ms": {
                "min": round(latencies[0], 2),
                "mean": round(statistics.mean(latencies), 2),
                "p50": round(p50, 2),
                "p95": round(p95, 2),
                "max": round(latencies[-1], 2),
            },
            "endpoints_tested": endpoints,
        }

        if json_out:
            with open(json_out, "w", encoding="utf-8") as fh:
                json.dump(summary, fh, indent=2)

        self.stdout.write(json.dumps(summary, indent=2))

