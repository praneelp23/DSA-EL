"""Run after make, with the scheduler ports free. Uses only local echo jobs."""
import subprocess as sp, time, json, urllib.request as http
processes=[]
def launch(*args):
    p=sp.Popen(args,stdin=sp.PIPE)
    processes.append(p)
def api(path='state',body=None):
    with http.urlopen('http://127.0.0.1:8081/api/'+path,
                      None if body is None else json.dumps(body).encode(),timeout=4) as r:
        return json.load(r)
def wait(pred):
    for _ in range(100):
        assert all(p.poll() is None for p in processes)
        try:
            state=api()
            if pred(state): return state
        except OSError: pass
        time.sleep(.08)
    raise AssertionError("Timeout")
def worker(c,m,s):
    launch('./worker','127.0.0.1','--cores',str(c),'--ram',str(m),'--score',str(s))
    return wait(lambda a:sum(w['cpu_cores']>0 for w in a['workers'])==len(processes)-1)
def submit(level,priority,**extra):
    api('tasks',dict(command='echo test',priority=priority,complexity=level,**extra))
def done(n):
    return wait(lambda a:sum(t['status']=='completed' for t in a['tasks'])==n)['tasks']
try:
    launch('./scheduler')
    wait(lambda a: not a['workers'] and not a['tasks'])
    worker(2,4096,20)
    worker(4,8192,45)
    state=worker(12,32768,90)
    ids={w['capability_score']:w['worker_id'] for w in state['workers']}
    submit(4,100,min_ram_mb=40000)
    submit(3,90)
    submit(2,80)
    submit(1,70)
    api('tasks/execute',{})
    tasks=done(3)
    assert tasks[0]['status']=='pending'
    assert [t['worker_id'] for t in tasks[1:]]==[ids[90],ids[45],ids[20]],tasks
    worker(16,64000,95)
    assert done(4)[0]['worker_id'] not in ids.values()
    time.sleep(2.5)
    submit(3,10)
    api('tasks/execute',{})
    assert done(5)[4]['worker_id']==done(5)[0]['worker_id']
    submit(1,10)
    api('tasks/execute',{})
    assert done(6)[5]['worker_id']==ids[20]
    launch('./worker','127.0.0.1')
    wait(lambda a:any(w['memory_mb']>0 and not w['demo'] for w in a['workers']))
    print("PASS: backfill, registration, refresh, strongest, best fit and Linux telemetry")
finally:
    for p in processes:
        p.terminate()
        p.wait()

