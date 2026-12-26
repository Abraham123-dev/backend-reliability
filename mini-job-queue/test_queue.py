import time

from job_queue import MiniJobQueue


def _wait_for(queue, job_id, wanted, timeout=2.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        if queue.status(job_id) in wanted:
            return True
        time.sleep(0.02)
    return False


def test_job_runs():
    ran = []
    q = MiniJobQueue(workers=1)
    job_id = q.enqueue(lambda: ran.append(1))
    assert _wait_for(q, job_id, {"done"})
    assert ran == [1]


def test_failing_job_goes_to_dlq():
    attempts = []

    def fail():
        attempts.append(1)
        raise RuntimeError("boom")

    q = MiniJobQueue(workers=1, max_retries=2, retry_delay=0.01)
    job_id = q.enqueue(fail)
    assert _wait_for(q, job_id, {"dead-lettered"})
    assert len(attempts) == 3  # 1 try + 2 retries
    assert len(q.dead_letter) == 1
