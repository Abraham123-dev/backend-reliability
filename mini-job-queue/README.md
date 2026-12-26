# Mini Job Queue

A tiny in-memory job queue in Python (stdlib only): enqueue a job, workers run it in the background, failed jobs retry, and jobs that keep failing go to a dead-letter queue (DLQ).

## How it works

- `enqueue(fn, *args)` returns a job id immediately — the caller does not wait.
- A worker thread picks jobs up in order and runs them.
- On failure a job retries up to `max_retries`, with a short delay between tries.
- After the last retry it moves to the DLQ instead of being lost or retried forever.
- `status(job_id)` tells you if a job is queued, running, done, failed, or dead-lettered.

This is the same shape as the bigger Job Queue project in the 15-day sprint (Postgres + Redis Streams), just stripped down so the idea is easy to read.

## Run the demo

```bash
python job_queue.py
```

## Files

- `job_queue.py` — `MiniJobQueue` + a small demo
- `test_queue.py` — checks a job runs, a failing job retries then lands in the DLQ
