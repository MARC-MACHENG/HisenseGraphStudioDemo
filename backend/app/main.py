from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.db import Base, engine
from app.routers.api import router
from app.config.settings import settings

Base.metadata.create_all(bind=engine)
app = FastAPI(title=settings.app_name, version="0.2.0", description="Market complaint quality root-cause analysis POC backend")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3000"], allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])
app.include_router(router)

@app.get("/health")
def health():
    return {"status": "ok", "app": settings.app_name}
