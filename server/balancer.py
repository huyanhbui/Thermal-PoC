"""Job queue + dispatch rules. Agents PULL jobs (next_job). Core rules:
flagged (at-risk) nodes get nothing; warm-but-safe nodes are throttled to
every 2nd request; targeted jobs (calibration) only go to their target node.
FastAPI runs sync `def` routes in a threadpool, so two agents can call
next_job/enqueue_job concurrently -- every mutating public method is guarded
by a single lock to keep the scan+delete and counter updates atomic."""
import logging
import threading
import uuid
from collections import deque

log = logging.getLogger("balancer")
WARM_MARGIN_C = 5.0

class LoadBalancer:
    def __init__(self, max_queue=10):
        self.max_queue = max_queue
        self._queue = deque()
        self._flags = set()
        self._dispatched = {}
        self._poll_count = {}
        self._lock = threading.Lock()

    def enqueue_job(self, duration_s=10, cores=0, target=None):
        with self._lock:
            if len(self._queue) >= self.max_queue:
                return None
            job = {"id": uuid.uuid4().hex[:8], "duration_s": duration_s,
                   "cores": cores, "target": target}
            self._queue.append(job)
            return job

    def set_flag(self, node, flagged):
        with self._lock:
            before = node in self._flags
            (self._flags.add if flagged else self._flags.discard)(node)
            if flagged != before:
                log.info("[BALANCER] %s %s", node,
                         "FLAGGED - no new jobs" if flagged else "cleared - jobs resume")

    def is_flagged(self, node):
        with self._lock:
            return node in self._flags

    def _throttled(self, node, node_temps):
        # Called only from next_job, which already holds the lock.
        safe = {n: t for n, t in node_temps.items()
                if n not in self._flags and t is not None}
        if node not in safe or len(safe) < 2:
            return False
        if safe[node] <= min(safe.values()) + WARM_MARGIN_C:
            return False
        count = self._poll_count.get(node, 0) + 1
        self._poll_count[node] = count
        return count % 2 == 1   # skip 1st, serve 2nd, skip 3rd...

    def next_job(self, node, node_temps):
        with self._lock:
            if node in self._flags:
                return None
            if self._throttled(node, node_temps):
                return None
            for i, job in enumerate(self._queue):
                if job["target"] in (None, node):
                    del self._queue[i]
                    self._dispatched[node] = self._dispatched.get(node, 0) + 1
                    log.info("[BALANCER] job %s -> %s (%ss, cores=%s)",
                             job["id"], node, job["duration_s"], job["cores"])
                    return job
            return None

    def stats(self):
        with self._lock:
            return {"queue_len": len(self._queue), "dispatched": dict(self._dispatched)}
