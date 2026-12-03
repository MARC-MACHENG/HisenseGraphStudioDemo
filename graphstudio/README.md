# GraphStudio RMGS MCP connection

This POC does **not** connect directly to `gs.siemens-icx.com.cn` from FastAPI. FastAPI is an MCP client and connects to the RMGS MCP Server endpoint. The RMGS MCP Server reads `ags-config.json` and connects onward to the AGS host/port/graphmart.

## 1. Prepare AGS config

Copy `ags-config.example.json` to `ags-config.json`. The template contains the supplied values:

- AGS host: `gs.siemens-icx.com.cn`
- AGS port: `8080`
- Graphmart: `http://cambridgesemantics.com/Graphmart/2ec7910e75ed4aca9071763c600cc253`
- username is left blank, matching the supplied connection sample
- password is read from `AGS_PASSWORD`

Do not commit real credentials. In PowerShell:

```powershell
$env:AGS_PASSWORD = "<your-password>"
```

If AGS needs a username, fill it in the local `ags-config.json`; the provided sample had an empty username.

## 2. Start RMGS MCP Server in read-only mode

```bash
pip install siemens-graph-studio-mcp-server
siemens-graph-studio-mcp-server --config graphstudio/ags-config.json --mode explore --transport sse --port 8000
```

The read-only SSE MCP endpoint is expected at `http://localhost:8000/sse` from the host. Never start this POC against `--mode create`.

## 3. FastAPI connection

When backend runs directly on the host:

```dotenv
GRAPHSTUDIO_MCP_TRANSPORT=sse
GRAPHSTUDIO_MCP_URL=http://localhost:8000/sse
```

When backend runs in Docker Desktop and RMGS runs on the host:

```dotenv
GRAPHSTUDIO_MCP_TRANSPORT=sse
GRAPHSTUDIO_MCP_URL=http://host.docker.internal:8000/sse
```

If RMGS MCP is already running elsewhere, set `GRAPHSTUDIO_MCP_URL` to its reachable SSE endpoint. The AGS host/port/graphmart settings belong to RMGS `ags-config.json`, not the FastAPI `.env`.
