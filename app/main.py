from fastapi import FastAPI

from scheduler.engine.orchestrator import Orchestrator


app = FastAPI(title="Scheduling POC", version="0.1.0")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/schedule")
def schedule(request: dict):
    """
    Minimal POC endpoint.

    Expected request shape (flexible):
      {
        "request_id": "abc",
        "payload": {...}
      }
    """
    orchestrator = Orchestrator()
    result = orchestrator.run(request)
    return result

