"""Local capability demo. Run from the project root with make demo."""
import json
import os
import socket
import subprocess
import time
from urllib.request import Request, urlopen

children = []


def launch(*args):
    children.append(subprocess.Popen(
        args, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
        env={**os.environ, "SCHEDULER_LOCAL_ONLY": "1"}))


def api(path="state", data=None):
    req = Request("http://127.0.0.1:8081/api/" + path,
                  None if data is None else json.dumps(data).encode(),
                  {"Content-Type": "application/json"})
    with urlopen(req, timeout=3) as response:
        return json.load(response)


def wait_for(condition):
    for _ in range(100):
        if any(p.poll() is not None for p in children):
            raise RuntimeError("A demo process stopped unexpectedly")
        try:
            state = api()
            if condition(state):
                return state
        except ConnectionRefusedError:
            pass
        except OSError:
            pass
        time.sleep(.1)
    raise RuntimeError("Timed out waiting for the scheduler")


def main():
    for port in (8080, 8081):
        with socket.socket() as probe:
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            probe.bind(("127.0.0.1", port))
    launch("./scheduler")
    wait_for(lambda s: not s["workers"] and not s["tasks"])
    for cores, ram, score in [(2, 4096, 20), (4, 8192, 45), (12, 32768, 90)]:
        launch("./worker", "127.0.0.1", "--cores", str(cores),
               "--ram", str(ram), "--score", str(score))
        wait_for(lambda s: any(w["capability_score"] == score for w in s["workers"]))
    for name, priority, level in [("heavy", 90, 3), ("medium", 70, 2), ("light", 50, 1)]:
        api("tasks", dict(command="echo " + name, priority=priority, complexity=level))
    api("tasks/execute", {})
    result = wait_for(lambda s: sum(t["status"] == "completed" for t in s["tasks"]) >= 3)
    scores = {w["worker_id"]: w["capability_score"] for w in result["workers"]}
    for task in result["tasks"][:3]:
        worker = task["worker_id"]
        print(task["command"], "-> worker", worker, "score", scores[worker], flush=True)
    print("Demo running. Press Ctrl+C to stop.", flush=True)
    children[0].wait()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    finally:
        for process in children:
            process.terminate()
            process.wait()
