# TODO (Fatima): POST /v1/classify (API_CONTRACT.md section 6), Bearer SERVICE_TOKEN check
from fastapi import FastAPI

app = FastAPI(title="Pehredaar vision service")


@app.get("/v1/health")
def health():
    return {"ok": True, "model": None}
