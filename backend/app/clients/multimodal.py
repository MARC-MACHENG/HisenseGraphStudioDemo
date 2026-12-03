from __future__ import annotations
import asyncio
import json
from pathlib import Path
from typing import Any
import httpx
from app.config.settings import settings

LATEST_TRACE: dict[str, Any] = {"request": None, "response": None}


class MultimodalClient:
    def _headers(self) -> dict[str, str]:
        if not settings.multimodal_api_key:
            return {}
        value = f"{settings.multimodal_auth_scheme} {settings.multimodal_api_key}".strip()
        return {settings.multimodal_auth_header: value}

    async def _post_image(self, client: httpx.AsyncClient, url: str, path: str, field: str,
                          extra_data: dict[str, str] | None = None) -> dict[str, Any]:
        file_path = Path(path)
        content_type = "image/jpeg" if file_path.suffix.lower() in {".jpg", ".jpeg"} else "image/png"
        with file_path.open("rb") as stream:
            response = await client.post(
                url,
                files={field: (file_path.name, stream, content_type)},
                data=extra_data or {},
                headers=self._headers(),
            )
        response.raise_for_status()
        try:
            return response.json()
        except ValueError:
            return {"raw_text": response.text}

    async def infer_one(self, image_path: str, complaint_text: str) -> dict[str, Any]:
        if not settings.yolo_api_url or not settings.vlm_api_url:
            raise RuntimeError("YOLO_API_URL and VLM_API_URL must both be configured before image inference.")
        async with httpx.AsyncClient(timeout=settings.multimodal_timeout_seconds) as client:
            yolo_task = self._post_image(client, settings.yolo_api_url, image_path, settings.yolo_image_field)
            vlm_task = self._post_image(
                client, settings.vlm_api_url, image_path, settings.vlm_image_field,
                {settings.vlm_prompt_field: complaint_text},
            )
            yolo, vlm = await asyncio.gather(yolo_task, vlm_task)
        LATEST_TRACE["request"] = {"image": Path(image_path).name, "complaint_text": complaint_text,
                                   "yolo_url": settings.yolo_api_url, "vlm_url": settings.vlm_api_url}
        LATEST_TRACE["response"] = {"yolo": yolo, "vlm": vlm}
        return {"image": Path(image_path).name, "yolo": yolo, "vlm": vlm}

    async def infer_many(self, image_paths: list[str], complaint_text: str) -> list[dict[str, Any]]:
        # Multiple images are processed concurrently. A failed image does not discard
        # successful results from the other images.
        global LATEST_TRACE
        results = await asyncio.gather(
            *(self.infer_one(path, complaint_text) for path in image_paths),
            return_exceptions=True,
        )
        normalized: list[dict[str, Any]] = []
        for path, result in zip(image_paths, results):
            if isinstance(result, BaseException):
                normalized.append({
                    "image": Path(path).name,
                    "inference_status": "error",
                    "error": f"{type(result).__name__}: {result}",
                })
            else:
                normalized.append(result)
        LATEST_TRACE.clear()
        LATEST_TRACE.update({
            "request": {"image_count": len(image_paths), "complaint_text": complaint_text,
                        "yolo_url": settings.yolo_api_url, "vlm_url": settings.vlm_api_url},
            "response": normalized,
        })
        return normalized

    @staticmethod
    def extract_text(payload: Any, json_path: str) -> str:
        current = payload
        for part in (json_path or "").split("."):
            if not part:
                continue
            if isinstance(current, dict):
                current = current.get(part)
            else:
                current = None
                break
        if isinstance(current, str):
            return current
        if isinstance(current, list):
            return " ".join(str(x) for x in current if isinstance(x, (str, int, float)))
        if current is not None:
            return json.dumps(current, ensure_ascii=False)
        return ""


multimodal = MultimodalClient()
