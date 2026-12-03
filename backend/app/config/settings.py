from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Quality Root Cause POC"
    database_url: str = "sqlite:///./poc.db"
    upload_dir: str = "./uploads"

    # Milvus
    milvus_uri: str = "http://localhost:19530"
    milvus_token: str = ""
    milvus_collection: str = "hisense_mkt_defects"
    milvus_top_k: int = 5
    defect_similarity_threshold: float = 0.80
    embedding_name_weight: float = 0.65

    # OpenAI-compatible embedding endpoint (Qwen Model Studio / other provider)
    embedding_api_base_url: str = "https://dashscope.aliyuncs.com/compatible-mode/v1"
    embedding_api_key: str = ""
    embedding_model: str = "qwen3.7-text-embedding"
    embedding_dimensions: int = 1024
    embedding_timeout_seconds: int = 60

    # GraphStudio MCP; the RMGS server itself must be started with --mode explore.
    graphstudio_mcp_transport: str = "sse"  # sse | streamable-http
    graphstudio_mcp_url: str = "http://localhost:8000/sse"
    graphstudio_mcp_timeout_seconds: int = 60
    graphstudio_sparql_argument_name: str = ""  # auto-detect from execute_sparql_query inputSchema when blank
    ontology_mapping_path: str = "./app/config/ontology_mapping.json"

    # Remote multi-modal services. Exact request/response schema can be adjusted here.
    yolo_api_url: str = ""
    vlm_api_url: str = ""
    multimodal_api_key: str = ""
    multimodal_auth_header: str = "Authorization"
    multimodal_auth_scheme: str = "Bearer"
    yolo_image_field: str = "file"
    vlm_image_field: str = "file"
    vlm_prompt_field: str = "prompt"
    vlm_text_json_path: str = "description"
    multimodal_timeout_seconds: int = 120

    model_config = SettingsConfigDict(env_file=".env", extra="ignore", case_sensitive=False)


settings = Settings()
