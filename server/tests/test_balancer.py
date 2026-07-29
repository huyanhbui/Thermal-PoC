from balancer import LoadBalancer

def fill(lb, n=5):
    for _ in range(n):
        lb.enqueue_job()

def test_fifo_dispatch_and_stats():
    lb = LoadBalancer()
    j1 = lb.enqueue_job(duration_s=7, cores=2)
    fill(lb, 1)
    got = lb.next_job("Node-A", {"Node-A": 50.0})
    assert got["id"] == j1["id"] and got["duration_s"] == 7 and got["cores"] == 2
    assert lb.stats() == {"queue_len": 1, "dispatched": {"Node-A": 1}}

def test_flagged_node_never_gets_jobs():
    lb = LoadBalancer()
    fill(lb)
    lb.set_flag("Node-A", True)
    assert lb.is_flagged("Node-A")
    assert lb.next_job("Node-A", {"Node-A": 80.0, "Node-B": 50.0}) is None
    lb.set_flag("Node-A", False)
    assert lb.next_job("Node-A", {"Node-A": 80.0}) is not None

def test_queue_cap():
    lb = LoadBalancer(max_queue=2)
    assert lb.enqueue_job() is not None
    assert lb.enqueue_job() is not None
    assert lb.enqueue_job() is None

def test_warm_node_served_every_second_request():
    lb = LoadBalancer()
    fill(lb, 6)
    temps = {"Node-A": 60.0, "Node-B": 50.0}   # A is >5°C warmer
    results = [lb.next_job("Node-A", temps) for _ in range(4)]
    assert [r is not None for r in results] == [False, True, False, True]

def test_targeted_job_only_goes_to_target():
    lb = LoadBalancer()
    tj = lb.enqueue_job(target="Node-B")
    assert lb.next_job("Node-A", {"Node-A": 50.0, "Node-B": 50.0}) is None
    assert lb.next_job("Node-B", {"Node-A": 50.0, "Node-B": 50.0})["id"] == tj["id"]
