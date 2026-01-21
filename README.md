## Scheduling POC (FastAPI + Agentic Orchestrator)

This is a lightweight scheduling proof-of-concept built with **FastAPI** and a simple **agent orchestrator**.

### Quickstart

Create a venv and install deps:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Run the API:

```bash
uvicorn app.main:app --reload
```

Try it:

```bash
curl -s -X POST "http://127.0.0.1:8000/schedule" \
  -H "content-type: application/json" \
  -d '{"request_id":"demo-1","payload":{"orders":[{"id":"O1","qty":10}]}}' | python3 -m json.tool
```

