from __future__ import annotations
import asyncio
import json
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

from mcp import ClientSession
from mcp.client.sse import sse_client
from mcp.client.streamable_http import streamablehttp_client

from app.config.settings import settings


def _iri(value: str, label: str) -> str:
    value = (value or "").strip()
    if not (value.startswith("http://") or value.startswith("https://") or value.startswith("urn:")):
        raise ValueError(f"Ontology mapping is incomplete: {label} must be a full IRI (http/https/urn).")
    if ">" in value or "<" in value:
        raise ValueError(f"Invalid IRI value for {label}.")
    return f"<{value}>"


def _literal(value: str) -> str:
    return json.dumps(str(value), ensure_ascii=False)


def _suffix_match(variable: str, literal: str) -> str:
    """Match an ID stored either as a literal or as the tail of a resource IRI."""
    return (
        f'(STR({variable}) = {literal} || '
        f'STRENDS(STR({variable}), CONCAT("/", {literal})) || '
        f'STRENDS(STR({variable}), CONCAT("#", {literal})))'
    )


def _resource_id_match(left: str, right: str) -> str:
    """Match FK values and entity IDs whether represented as literals or full IRIs."""
    return (
        f'(STR({left}) = STR({right}) || '
        f'STRENDS(STR({left}), CONCAT("/", STR({right}))) || '
        f'STRENDS(STR({left}), CONCAT("#", STR({right}))) || '
        f'STRENDS(STR({right}), CONCAT("/", STR({left}))) || '
        f'STRENDS(STR({right}), CONCAT("#", STR({left}))))'
    )


LAST_SPARQL: str | None = None


def _load_mapping() -> dict[str, Any]:
    path = Path(settings.ontology_mapping_path)
    if not path.is_absolute():
        # Resolve relative to backend root when launched from project root or backend folder.
        candidates = [Path.cwd() / path, Path(__file__).resolve().parents[1] / "config" / "ontology_mapping.json"]
        path = next((candidate for candidate in candidates if candidate.exists()), path)
    if not path.exists():
        raise FileNotFoundError(f"Ontology mapping file not found: {path}")
    return json.loads(path.read_text(encoding="utf-8"))


class GraphStudioClient:
    """MCP client for RMGS MCP Server. Configure server with --mode explore."""

    @asynccontextmanager
    async def _session(self) -> AsyncIterator[ClientSession]:
        if not settings.graphstudio_mcp_url:
            raise RuntimeError("GRAPHSTUDIO_MCP_URL is not configured.")
        transport = settings.graphstudio_mcp_transport.lower()
        if transport == "sse":
            async with sse_client(settings.graphstudio_mcp_url) as (read_stream, write_stream):
                async with ClientSession(read_stream, write_stream) as session:
                    await session.initialize()
                    yield session
        elif transport in {"streamable-http", "streamable_http", "http"}:
            async with streamablehttp_client(settings.graphstudio_mcp_url) as (read_stream, write_stream, _):
                async with ClientSession(read_stream, write_stream) as session:
                    await session.initialize()
                    yield session
        else:
            raise ValueError("GRAPHSTUDIO_MCP_TRANSPORT must be 'sse' or 'streamable-http'.")

    async def list_tools(self) -> list[dict[str, Any]]:
        async with self._session() as session:
            result = await asyncio.wait_for(session.list_tools(), timeout=settings.graphstudio_mcp_timeout_seconds)
            return [
                {"name": tool.name, "description": tool.description, "input_schema": tool.inputSchema}
                for tool in result.tools
            ]

    async def call_read_tool(self, tool_name: str, arguments: dict[str, Any] | None = None) -> Any:
        allowed = {
            "list_servers", "list_graphmarts", "discover_knowledge_overview",
            "discover_available_ontologies", "discover_ontology_classes",
            "discover_class_data_properties", "discover_class_object_properties",
            "list_ontology_imports",
        }
        if tool_name not in allowed:
            raise ValueError("Tool is not in the POC read-only discovery allowlist.")
        async with self._session() as session:
            result = await asyncio.wait_for(session.call_tool(tool_name, arguments or {}),
                                            timeout=settings.graphstudio_mcp_timeout_seconds)
            if getattr(result, "isError", False):
                raise RuntimeError(self._tool_result_text(result))
            return self._parse_tool_result(result)

    @staticmethod
    def _find_query_argument(input_schema: dict[str, Any]) -> str:
        configured = settings.graphstudio_sparql_argument_name.strip()
        properties = (input_schema or {}).get("properties", {})
        if configured:
            if configured not in properties:
                raise ValueError(
                    f"GRAPHSTUDIO_SPARQL_ARGUMENT_NAME='{configured}' is not in execute_sparql_query inputSchema."
                )
            return configured
        for candidate in ("query", "sparql", "sparql_query", "query_string", "sparqlQuery"):
            if candidate in properties:
                return candidate
        required = (input_schema or {}).get("required", [])
        if len(required) == 1:
            return required[0]
        raise ValueError(
            "Cannot identify execute_sparql_query argument from MCP tool schema. "
            "Set GRAPHSTUDIO_SPARQL_ARGUMENT_NAME after inspecting /api/graph/mcp/tools."
        )

    async def execute_select(self, sparql: str) -> dict[str, Any]:
        global LAST_SPARQL
        LAST_SPARQL = sparql
        # Defence in depth: only read-only SPARQL query forms are permitted in this POC.
        normalized = sparql.lstrip().upper()
        if not normalized.startswith(("SELECT", "CONSTRUCT", "ASK", "DESCRIBE", "PREFIX", "BASE")):
            raise ValueError("Only SELECT/CONSTRUCT/ASK/DESCRIBE SPARQL is allowed in this POC.")
        forbidden = ("INSERT", "DELETE", "LOAD", "CLEAR", "CREATE", "DROP", "MOVE", "COPY", "ADD")
        if any(token in normalized for token in forbidden):
            raise ValueError("SPARQL update operations are blocked in this POC.")
        async with self._session() as session:
            tools = await asyncio.wait_for(session.list_tools(), timeout=settings.graphstudio_mcp_timeout_seconds)
            tool = next((t for t in tools.tools if t.name == "execute_sparql_query"), None)
            if tool is None:
                raise RuntimeError("MCP server does not expose execute_sparql_query. Start RMGS MCP with --mode explore.")
            argument_name = self._find_query_argument(tool.inputSchema or {})
            result = await asyncio.wait_for(
                session.call_tool("execute_sparql_query", {argument_name: sparql}),
                timeout=settings.graphstudio_mcp_timeout_seconds,
            )
            if getattr(result, "isError", False):
                raise RuntimeError(self._tool_result_text(result))
            parsed = self._parse_tool_result(result)
            return {"data": parsed, "sparql": sparql, "tool": "execute_sparql_query"}

    @staticmethod
    def _tool_result_text(result: Any) -> str:
        return "\n".join(getattr(item, "text", "") for item in (getattr(result, "content", None) or []))

    @classmethod
    def _parse_tool_result(cls, result: Any) -> Any:
        structured = getattr(result, "structuredContent", None)
        if structured is not None:
            return structured
        text = cls._tool_result_text(result).strip()
        if not text:
            return []
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            # Some MCP tools wrap the JSON in an informational preamble.
            start_candidates = [p for p in (text.find("{"), text.find("[")) if p >= 0]
            if start_candidates:
                start = min(start_candidates)
                for end in range(len(text), start, -1):
                    try:
                        return json.loads(text[start:end])
                    except json.JSONDecodeError:
                        continue
            return {"raw_text": text}

    @staticmethod
    def _rows(result: Any) -> list[dict[str, Any]]:
        if isinstance(result, dict):
            # MCP wrappers vary: structuredContent may contain data/results/result layers.
            for key in ("data", "result", "results", "rows", "bindings"):
                value = result.get(key)
                if value is None:
                    continue
                if key == "results" and isinstance(value, dict) and "bindings" in value:
                    return GraphStudioClient._rows(value["bindings"])
                return GraphStudioClient._rows(value)
        if not isinstance(result, list):
            return []
        rows: list[dict[str, Any]] = []
        for row in result:
            if not isinstance(row, dict):
                continue
            normalized = {}
            for key, value in row.items():
                if isinstance(value, dict) and "value" in value:
                    normalized[key] = value.get("value")
                else:
                    normalized[key] = value
            rows.append(normalized)
        return rows

    def _mapping_terms(self) -> tuple[dict[str, str], dict[str, str]]:
        mapping = _load_mapping()
        classes = mapping.get("classes", {})
        props = mapping.get("properties", {})
        return classes, props

    async def query_market_defects(self) -> list[dict[str, Any]]:
        classes, props = self._mapping_terms()
        required = {"mkt_defect": classes.get("mkt_defect"), "id": props.get("mkt_defect_id"), "name": props.get("mkt_defect_name")}
        missing = [key for key, value in required.items() if not value]
        if missing:
            raise ValueError(f"Ontology mapping missing: {', '.join(missing)}")
        desc = props.get("mkt_defect_desc")
        status = props.get("mkt_defect_status")
        classification = props.get("mkt_defect_classification")
        appearance_detection = props.get("mkt_defect_appearance_detection")
        optionals = []
        if desc: optionals.append(f"OPTIONAL {{ ?mkt {_iri(desc, 'mkt_defect_desc')} ?description . }}")
        if status: optionals.append(f"OPTIONAL {{ ?mkt {_iri(status, 'mkt_defect_status')} ?status . }}")
        if classification: optionals.append(f"OPTIONAL {{ ?mkt {_iri(classification, 'mkt_defect_classification')} ?classification . }}")
        if appearance_detection: optionals.append(f"OPTIONAL {{ ?mkt {_iri(appearance_detection, 'mkt_defect_appearance_detection')} ?appearanceDetection . }}")
        query = f"""
SELECT ?id ?name ?description ?status ?classification ?appearanceDetection
WHERE {{
  ?mkt a {_iri(classes['mkt_defect'], 'classes.mkt_defect')} ;
       {_iri(props['mkt_defect_id'], 'properties.mkt_defect_id')} ?id ;
       {_iri(props['mkt_defect_name'], 'properties.mkt_defect_name')} ?name .
  {' '.join(optionals)}
}}
LIMIT 20000
""".strip()
        result = await self.execute_select(query)
        rows = self._rows(result["data"])
        defects = [{
            "id": row.get("id"), "name": row.get("name"), "description": row.get("description", ""),
            "status": row.get("status", ""), "classification": row.get("classification", ""),
            "appearance_detection": row.get("appearanceDetection", ""),
        } for row in rows if row.get("id") and row.get("name")]
        # If status is present in the ontology, index only active/valid dictionary entries.
        if any(item.get("status") for item in defects):
            defects = [item for item in defects if item.get("status") in {"有效", "active", "valid", "Active", "Valid"}]
        return defects

    async def query_defect_chain(self, defect_code: str) -> dict[str, Any]:
        classes, props = self._mapping_terms()
        required_classes = ("mkt_defect", "case_defect", "root_cause", "long_term_action")
        required_props = (
            "mkt_defect_id", "mkt_defect_name", "case_defect_mkt_defect_id",
            "case_defect_root_cause_id", "case_defect_long_action_id", "root_cause_id", "root_cause_name",
            "root_cause_dimension", "long_action_id", "long_action_name",
        )
        missing = [f"classes.{k}" for k in required_classes if not classes.get(k)]
        missing += [f"properties.{k}" for k in required_props if not props.get(k)]
        if missing:
            raise ValueError("Ontology mapping incomplete: " + ", ".join(missing))

        optional_market_status = (
            f"OPTIONAL {{ ?market {_iri(props['mkt_defect_status'], 'properties.mkt_defect_status')} ?marketStatus . }}"
            if props.get("mkt_defect_status") else ""
        )
        optional_case_id = (
            f"OPTIONAL {{ ?case {_iri(props['case_defect_id'], 'properties.case_defect_id')} ?caseId . }}"
            if props.get("case_defect_id") else ""
        )
        optional_mfg_defect = (
            f"OPTIONAL {{ ?case {_iri(props['case_defect_mfg_defect_id'], 'properties.case_defect_mfg_defect_id')} ?manufacturingDefectId . }}"
            if props.get("case_defect_mfg_defect_id") else ""
        )
        optional_case_status = (
            f"OPTIONAL {{ ?case {_iri(props['case_defect_status'], 'properties.case_defect_status')} ?caseStatus . }}"
            if props.get("case_defect_status") else ""
        )
        optional_root_status = (
            f"OPTIONAL {{ ?root {_iri(props['root_cause_status'], 'properties.root_cause_status')} ?rootCauseStatus . }}"
            if props.get("root_cause_status") else ""
        )
        optional_action_status = (
            f"OPTIONAL {{ ?action {_iri(props['long_action_status'], 'properties.long_action_status')} ?longActionStatus . }}"
            if props.get("long_action_status") else ""
        )
        if defect_code.startswith("NAME::"):
            market_filter = f"FILTER(STR(?marketName) = {_literal(defect_code[6:])})"
        else:
            market_filter = f"FILTER({_suffix_match('?marketId', _literal(defect_code))})"
        query = f"""
SELECT ?marketId ?marketName ?marketStatus ?caseId ?caseStatus ?manufacturingDefectId
       ?rootCauseId ?rootCauseName ?dimension ?rootCauseStatus
       ?longActionId ?longActionName ?longActionStatus
WHERE {{
  ?market a {_iri(classes['mkt_defect'], 'classes.mkt_defect')} ;
          {_iri(props['mkt_defect_id'], 'properties.mkt_defect_id')} ?marketId ;
          {_iri(props['mkt_defect_name'], 'properties.mkt_defect_name')} ?marketName .
  {market_filter}
  {optional_market_status}

  # Link CaseDefect through the MktDefect entity ID. This works for both code-based
  # GraphStudio records and seed entries that can only be resolved by exact name.
  OPTIONAL {{
    ?case a {_iri(classes['case_defect'], 'classes.case_defect')} ;
          {_iri(props['case_defect_mkt_defect_id'], 'properties.case_defect_mkt_defect_id')} ?caseMarketRef .
    {optional_mfg_defect}
    FILTER({_resource_id_match('?caseMarketRef', '?marketId')})
    {optional_case_id}
    {optional_case_status}

    OPTIONAL {{
      ?case {_iri(props['case_defect_root_cause_id'], 'properties.case_defect_root_cause_id')} ?caseRootRef .
      ?root a {_iri(classes['root_cause'], 'classes.root_cause')} ;
            {_iri(props['root_cause_id'], 'properties.root_cause_id')} ?rootCauseId ;
            {_iri(props['root_cause_name'], 'properties.root_cause_name')} ?rootCauseName ;
            {_iri(props['root_cause_dimension'], 'properties.root_cause_dimension')} ?dimension .
      FILTER({_resource_id_match('?caseRootRef', '?rootCauseId')})
      {optional_root_status}

      OPTIONAL {{
        ?case {_iri(props['case_defect_long_action_id'], 'properties.case_defect_long_action_id')} ?caseActionRef .
        ?action a {_iri(classes['long_term_action'], 'classes.long_term_action')} ;
                {_iri(props['long_action_id'], 'properties.long_action_id')} ?longActionId ;
                {_iri(props['long_action_name'], 'properties.long_action_name')} ?longActionName .
        FILTER({_resource_id_match('?caseActionRef', '?longActionId')})
        {optional_action_status}
      }}
    }}
  }}
}}
""".strip()

        result = await self.execute_select(query)
        rows = self._rows(result["data"])
        if not rows:
            return {"market_defect": None, "manufacturing_defects": [], "root_causes": [], "raw_rows": [], "sparql": query}

        # Exact-name fallback is safe only when the name resolves to one canonical Hidata ID.
        # Do not aggregate root causes across different MktDefect records with duplicate names.
        if defect_code.startswith("NAME::"):
            unique_markets: dict[str, dict[str, Any]] = {}
            for row in rows:
                market_id = row.get("marketId")
                if market_id is not None:
                    unique_markets[str(market_id)] = {
                        "id": str(market_id),
                        "name": row.get("marketName"),
                        "status": row.get("marketStatus"),
                    }
            if len(unique_markets) > 1:
                return {
                    "market_defect": None,
                    "ambiguous_market_defects": list(unique_markets.values()),
                    "manufacturing_defects": [],
                    "root_causes": [],
                    "raw_rows": [],
                    "sparql": query,
                }

        market = {"id": rows[0].get("marketId"), "name": rows[0].get("marketName"),
                  "status": rows[0].get("marketStatus")}
        mfg: dict[str, dict[str, Any]] = {}
        roots: dict[str, dict[str, Any]] = {}
        valid_statuses = {"有效", "active", "valid", "Active", "Valid"}
        for row in rows:
            if row.get("caseStatus") and row.get("caseStatus") not in valid_statuses:
                continue
            if row.get("rootCauseStatus") and row.get("rootCauseStatus") not in valid_statuses:
                continue
            mfg_id = row.get("manufacturingDefectId")
            if mfg_id:
                mfg[str(mfg_id)] = {"id": str(mfg_id)}
            root_id = row.get("rootCauseId")
            if not root_id:
                continue
            key = str(root_id)
            root = roots.setdefault(key, {
                "id": key, "name": row.get("rootCauseName"), "dimension": row.get("dimension"),
                "status": row.get("rootCauseStatus"), "manufacturing_defect_ids": [], "long_term_actions": []
            })
            if mfg_id and str(mfg_id) not in root["manufacturing_defect_ids"]:
                root["manufacturing_defect_ids"].append(str(mfg_id))
            action_id = row.get("longActionId")
            if action_id and (not row.get("longActionStatus") or row.get("longActionStatus") in valid_statuses):
                action = {"id": str(action_id), "name": row.get("longActionName"),
                          "status": row.get("longActionStatus")}
                if not any(x["id"] == action["id"] for x in root["long_term_actions"]):
                    root["long_term_actions"].append(action)
        return {
            "market_defect": market,
            "manufacturing_defects": list(mfg.values()),
            "root_causes": list(roots.values()),
            "raw_rows": rows,
            "sparql": query,
        }


graphstudio = GraphStudioClient()
