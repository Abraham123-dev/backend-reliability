"""Mini job queue (stdlib only): background workers, retries, DLQ.

Usage:
    queue = MiniJobQueue(workers=2)
    job_id = queue.enqueue(send_email, "abraham@example.com")
    print(queue.status(job_id))
"""
import threading
import time
import uuid
from queue import Queue


class MiniJobQueue:
    def __init__(self, workers: int = 1, max_retries: int = 3, retry_delay: float = 0.1):
        self.max_retries = max_retries
        self.retry_delay = retry_delay
        self._jobs: Queue = Queue()
        self._status: dict[str, str] = {}
        self._attempts: dict[str, int] = {}
        self.dead_letter: list[dict] = []
        self._lock = threading.Lock()
        for _ in range(workers):
            threading.Thread(target=self._worker, daemon=True).start()

    def enqueue(self, fn, *args, **kwargs) -> str:
        job_id = str(uuid.uuid4())[:8]
        with self._lock:
            self._status[job_id] = "queued"
            self._attempts[job_id] = 0
        self._jobs.put((job_id, fn, args, kwargs))
        return job_id

    def status(self, job_id: str) -> str:
        return self._status.get(job_id, "unknown")

    def _worker(self):
        while True:
            job_id, fn, args, kwargs = self._jobs.get()
            with self._lock:
                self._status[job_id] = "running"
            try:
                fn(*args, **kwargs)
            except Exception as exc:  # noqa: BLE001 - demo queue, record and retry
                with self._lock:
                    self._attempts[job_id] += 1
                    attempt = self._attempts[job_id]
                if attempt <= self.max_retries:
                    with self._lock:
                        self._status[job_id] = "retrying"
                    time.sleep(self.retry_delay)
                    self._jobs.put((job_id, fn, args, kwargs))
                else:
                    with self._lock:
                        self._status[job_id] = "dead-lettered"
                        self.dead_letter.append({"id": job_id, "error": str(exc)})
            else:
                with self._lock:
                    self._status[job_id] = "done"
            finally:
                self._jobs.task_done()


if __name__ == "__main__":
    q = MiniJobQueue(workers=2)

    def greet(name):
        print(f"hello, {name}")

    def always_fails():
        raise RuntimeError("boom")

    ok = q.enqueue(greet, "abraham")
    bad = q.enqueue(always_fails)
    q._jobs.join()
    print(f"good job: {q.status(ok)}")
    print(f"bad job: {q.status(bad)}, DLQ: {q.dead_letter}")
