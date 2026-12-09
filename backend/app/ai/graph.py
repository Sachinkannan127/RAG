from collections.abc import AsyncIterator
import time
from typing import Annotated, Any, TypedDict
from uuid import uuid4
from fastapi.concurrency import run_in_threadpool
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_core.output_parsers import StrOutputParser
from langgraph.checkpoint.memory import MemorySaver
from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages
from app.ai.llm import (
    ModelChoice,
    OutputFormat,
    StructuredAnswer,
    _execute_tool,
    _with_runtime_clock,
    choose_model,
    get_chat_model,
    structured_from_messages,
)
from app.ai.tools import get_available_tools
from app.prompt import TOOLS_GUIDANCE
from app.rag.embedder import embed_query
from app.rag.pipeline import build_rag_system_prompt, get_vector_store


class AgentState(TypedDict):
    question: str
    model: str
    top_k: int
    source: str | None
    user_id: str
    use_rag: bool
    use_web_search: bool
    use_code_tools: bool
    use_memory: bool
    output_format: str
    system_prompt: str
    matches: list[dict[str, Any]]
    messages: Annotated[list[BaseMessage], add_messages]
    tool_round: int
    max_tool_rounds: int
    streamed_live: bool
    final_answer: str | None
    structured_answer: dict[str, Any] | None


def _emit(payload: dict[str, Any]) -> None:
    """Safely send a streaming event through LangGraph's StreamWriter."""
    try:
        writer = get_stream_writer()
        if writer is not None:
            writer(payload)
    except Exception:
        pass


def _engine_label(mode: str) -> str:
    choice = choose_model(mode)
    if choice.provider == "Groq":
        return "Groq (gpt-oss-20b)"
    if choice.provider == "Apinex":
        return f"Apinex ({choice.model})"
    return "Gemini (3.5 Flash)"


def _model_messages(state: AgentState) -> list[BaseMessage]:
    """Combine fresh SystemMessage with conversation/tool messages."""
    non_system = [m for m in state.get("messages", []) if not isinstance(m, SystemMessage)]
    return [SystemMessage(content=state["system_prompt"]), *non_system]


async def retrieve_node(state: AgentState) -> dict[str, Any]:
    """Embed query and fetch matching context chunks from MongoDB Atlas."""
    _emit({
        "type": "step",
        "step": "embed",
        "label": "Embedding query · gemini-embedding-001",
        "status": "running",
    })
    t0 = time.perf_counter()
    query_vec = await run_in_threadpool(embed_query, state["question"])
    _emit({
        "type": "step",
        "step": "embed",
        "label": "Embedded query · 3072 dims",
        "status": "completed",
        "ms": round((time.perf_counter() - t0) * 1000),
    })

    _emit({
        "type": "step",
        "step": "search",
        "label": "Searching MongoDB Chatbot.documents",
        "status": "running",
    })
    t1 = time.perf_counter()
    matches = await run_in_threadpool(
        get_vector_store().similarity_search,
        query_vec,
        state.get("top_k", 5),
        state.get("source"),
        state.get("user_id") or "default",
    )
    _emit({
        "type": "step",
        "step": "search",
        "label": f"Retrieved {len(matches)} context chunks",
        "status": "completed",
        "ms": round((time.perf_counter() - t1) * 1000),
    })

    serialized = [
        {
            "source": m.source,
            "chunk_index": m.chunk_index,
            "score": round(m.score, 4),
            "text": m.text,
            "chars": len(m.text),
        }
        for m in matches
    ]
    _emit({"type": "context", "matches": serialized})
    return {
        "matches": serialized,
        "system_prompt": build_rag_system_prompt(matches),
    }


async def prepare_node(state: AgentState) -> dict[str, Any]:
    """Build runtime clock-aware system prompt, preload LangMem facts, and append HumanMessage."""
    base_prompt = state.get("system_prompt") or None
    prompt_with_clock = _with_runtime_clock(base_prompt)
    if state.get("use_web_search") or state.get("use_code_tools") or state.get("use_memory"):
        prompt_with_clock = f"{prompt_with_clock}{TOOLS_GUIDANCE}"
    if state.get("use_memory"):
        from app.memory import format_memories_prompt

        memory_block = await run_in_threadpool(
            format_memories_prompt,
            state.get("user_id") or "default",
        )
        if memory_block:
            prompt_with_clock = f"{prompt_with_clock}{memory_block}"

    return {
        "system_prompt": prompt_with_clock,
        "messages": [HumanMessage(content=state["question"])],
        "tool_round": 0,
        "streamed_live": False,
        "final_answer": None,
        "structured_answer": None,
    }


def _synthesis_messages(state: AgentState) -> list[BaseMessage]:
    """Flatten gathered ToolMessage observations into a clean final synthesis prompt."""
    findings = [
        f"[{getattr(m, 'name', None) or 'tool'}]\n{m.content}"
        for m in state.get("messages", [])
        if isinstance(m, ToolMessage)
    ]
    if not findings:
        return [SystemMessage(content=state["system_prompt"]), HumanMessage(content=state["question"])]

    joined = "\n\n---\n\n".join(findings)
    return [
        SystemMessage(content=state["system_prompt"]),
        HumanMessage(
            content=(
                f"{state['question']}\n\n"
                f"Evidence gathered from tools (do not call any more tools; answer directly using this evidence):\n\n"
                f"{joined}"
            )
        ),
    ]


async def agent_node(state: AgentState) -> dict[str, Any]:
    """Run one LangChain tool-calling reasoning step inside LangGraph."""
    tool_round = state.get("tool_round", 0)
    use_web = bool(state.get("use_web_search", False))
    use_code = bool(state.get("use_code_tools", False))
    use_memory = bool(state.get("use_memory", False))
    if tool_round == 0:
        if use_memory and not use_web and not use_code:
            scope_label = "Checking LangMem long-term memory"
        elif use_web and use_code:
            scope_label = "Checking agent tools (Web & Code)"
        elif use_code:
            scope_label = "Checking code tools (Multi-Language & Repo)"
        else:
            scope_label = "Checking web search tools (Tavily & KeenAble)"
        _emit({
            "type": "step",
            "step": "tools_check",
            "label": scope_label,
            "status": "running",
        })

    max_rounds = state.get("max_tool_rounds", 3)
    tools = get_available_tools(
        enable_web_search=use_web,
        enable_rag_search=False,
        enable_code_tools=use_code,
        enable_memory_tools=use_memory,
        user_id=state.get("user_id") or "default",
    )
    can_stream = state.get("output_format") != OutputFormat.JSON.value
    base_llm = get_chat_model(state["model"], streaming=can_stream)
    runnable = (
        base_llm.bind_tools(tools)
        if (tools and tool_round + 1 < max_rounds)
        else base_llm
    )
    prompt_msgs = _model_messages(state) if (tools and tool_round + 1 < max_rounds) else _synthesis_messages(state)

    if not can_stream:
        ai_msg = await runnable.ainvoke(prompt_msgs)
        tool_calls = getattr(ai_msg, "tool_calls", None) or []
        if not tool_calls:
            _emit({
                "type": "step",
                "step": "tools_check",
                "label": "Tool execution complete" if tool_round > 0 else "Answered directly without tool calls",
                "status": "completed",
            })
        return {
            "messages": [ai_msg],
            "tool_round": tool_round + 1,
            "streamed_live": False,
        }

    gathered = None
    saw_tool_calls = False
    started_generate = False
    t_gen = time.perf_counter()

    async for chunk in runnable.astream(prompt_msgs):
        gathered = chunk if gathered is None else gathered + chunk
        if getattr(chunk, "tool_call_chunks", None) or getattr(chunk, "tool_calls", None):
            saw_tool_calls = True
            continue
        delta = str(getattr(chunk, "content", "") or "")
        if not saw_tool_calls and delta:
            if not started_generate:
                started_generate = True
                _emit({
                    "type": "step",
                    "step": "tools_check",
                    "label": "Tool execution complete" if tool_round > 0 else "Answered directly without tool calls",
                    "status": "completed",
                })
                engine = _engine_label(state["model"])
                _emit({
                    "type": "step",
                    "step": "generate",
                    "label": f"Generating {state['output_format']} · {state['model']} ({engine})",
                    "status": "running",
                })
            _emit({"type": "token", "text": delta})

    final_calls = getattr(gathered, "tool_calls", None) or [] if gathered is not None else []
    ai_msg = (
        AIMessage(
            content=str(getattr(gathered, "content", "") or ""),
            tool_calls=final_calls,
        )
        if gathered is not None
        else AIMessage(content="")
    )

    if not final_calls and not started_generate:
        _emit({
            "type": "step",
            "step": "tools_check",
            "label": "Tool execution complete" if tool_round > 0 else "Answered directly without tool calls",
            "status": "completed",
        })

    if not final_calls and started_generate:
        engine = _engine_label(state["model"])
        _emit({
            "type": "step",
            "step": "generate",
            "label": f"Generated {state['output_format']} · {state['model']} ({engine})",
            "status": "completed",
            "ms": round((time.perf_counter() - t_gen) * 1000),
        })

    return {
        "messages": [ai_msg],
        "tool_round": tool_round + 1,
        "streamed_live": bool(started_generate and not final_calls),
    }


async def tools_node(state: AgentState) -> dict[str, Any]:
    """Execute requested tools (Tavily, KeenAble, Clock, RAG) and append ToolMessages."""
    last = state["messages"][-1]
    tool_calls = getattr(last, "tool_calls", None) or []
    round_idx = max(0, state.get("tool_round", 1) - 1)
    tools = get_available_tools(
        enable_web_search=bool(state.get("use_web_search", False)),
        enable_rag_search=False,
        enable_code_tools=bool(state.get("use_code_tools", False)),
        enable_memory_tools=bool(state.get("use_memory", False)),
        user_id=state.get("user_id") or "default",
    )
    tool_map = {t.name: t for t in tools}

    tool_messages: list[ToolMessage] = []
    for call_idx, call in enumerate(tool_calls):
        name = call.get("name", "tool")
        args = call.get("args") or {}
        step_id = f"tool_{round_idx}_{call_idx}"
        arg_preview = (
            args.get("query")
            or args.get("file_path")
            or args.get("timezone_name")
            or args.get("language")
            or ("python" if name == "run_python_code" else "")
        )
        label = f"Tool · {name}" + (f" ({str(arg_preview)[:40]})" if arg_preview else "")

        _emit({
            "type": "step",
            "step": step_id,
            "label": label,
            "status": "running",
        })

        t0 = time.perf_counter()
        tool_obj = tool_map.get(name)
        if tool_obj is None:
            output = f"Tool '{name}' is not available."
        else:
            try:
                output = await _execute_tool(tool_obj, args)
                if name == "manage_memory":
                    from app.memory import sync_namespace_to_mongo

                    await run_in_threadpool(sync_namespace_to_mongo, state.get("user_id") or "default")
            except Exception as exc:
                output = f"Tool '{name}' failed: {exc}"

        _emit({
            "type": "step",
            "step": step_id,
            "label": label,
            "status": "completed",
            "ms": round((time.perf_counter() - t0) * 1000),
        })

        tool_messages.append(
            ToolMessage(
                content=output,
                tool_call_id=call.get("id") or f"call_{round_idx}_{call_idx}",
                name=name,
            )
        )

    return {"messages": tool_messages}


async def direct_stream_node(state: AgentState) -> dict[str, Any]:
    """Stream Markdown tokens directly from ChatOpenAI without extra tool roundtrips."""
    mode = state["model"]
    engine = _engine_label(mode)
    _emit({
        "type": "step",
        "step": "generate",
        "label": f"Generating {state['output_format']} · {mode} ({engine})",
        "status": "running",
    })
    t0 = time.perf_counter()

    chain = get_chat_model(mode, streaming=True) | StrOutputParser()
    chunks: list[str] = []
    async for chunk in chain.astream(_model_messages(state)):
        if chunk:
            chunks.append(chunk)
            _emit({"type": "token", "text": chunk})

    full_text = "".join(chunks)
    _emit({
        "type": "step",
        "step": "generate",
        "label": f"Generated {state['output_format']} · {mode} ({engine})",
        "status": "completed",
        "ms": round((time.perf_counter() - t0) * 1000),
    })
    return {
        "messages": [AIMessage(content=full_text)],
        "final_answer": full_text,
    }


async def emit_answer_node(state: AgentState) -> dict[str, Any]:
    """Emit the agent's Markdown answer immediately (or stream synthesis if needed)."""
    messages = _model_messages(state)
    last = messages[-1] if messages else None
    has_calls = bool(getattr(last, "tool_calls", None)) if last else False
    ready_text = str(last.content or "").strip() if (last and isinstance(last, AIMessage) and not has_calls) else ""

    if state.get("streamed_live") and ready_text:
        return {"final_answer": ready_text}

    mode = state["model"]
    engine = _engine_label(mode)
    _emit({
        "type": "step",
        "step": "generate",
        "label": f"Generating {state['output_format']} · {mode} ({engine})",
        "status": "running",
    })
    t0 = time.perf_counter()

    full_text = ready_text
    if ready_text:
        _emit({"type": "token", "text": ready_text})
    else:
        chain = get_chat_model(mode, streaming=True) | StrOutputParser()
        chunks: list[str] = []
        async for chunk in chain.astream(messages):
            if chunk:
                chunks.append(chunk)
                _emit({"type": "token", "text": chunk})
        full_text = "".join(chunks)

    _emit({
        "type": "step",
        "step": "generate",
        "label": f"Generated {state['output_format']} · {mode} ({engine})",
        "status": "completed",
        "ms": round((time.perf_counter() - t0) * 1000),
    })
    return {"final_answer": full_text}


async def structured_node(state: AgentState) -> dict[str, Any]:
    """Generate a Pydantic-validated StructuredAnswer JSON payload."""
    mode = state["model"]
    engine = _engine_label(mode)
    _emit({
        "type": "step",
        "step": "generate",
        "label": f"Generating {state['output_format']} · {mode} ({engine})",
        "status": "running",
    })
    t0 = time.perf_counter()

    msgs = _model_messages(state)
    if msgs and isinstance(msgs[-1], AIMessage) and not getattr(msgs[-1], "tool_calls", None):
        msgs = msgs[:-1]

    structured = await structured_from_messages(msgs, mode=mode)
    data = structured.model_dump()
    _emit({"type": "structured", "data": data})
    _emit({
        "type": "step",
        "step": "generate",
        "label": f"Generated {state['output_format']} · {mode} ({engine})",
        "status": "completed",
        "ms": round((time.perf_counter() - t0) * 1000),
    })
    return {
        "messages": [AIMessage(content=structured.model_dump_json())],
        "structured_answer": data,
    }


def _route_start(state: AgentState) -> str:
    return "retrieve" if state.get("use_rag") else "prepare"


def _route_after_prepare(state: AgentState) -> str:
    if state.get("use_web_search") or state.get("use_code_tools") or state.get("use_memory"):
        return "agent"
    if state.get("output_format") == OutputFormat.JSON.value:
        return "structured"
    return "direct_stream"


def _route_after_agent(state: AgentState) -> str:
    last = state["messages"][-1]
    tool_calls = getattr(last, "tool_calls", None) or []
    if tool_calls and state.get("tool_round", 0) < state.get("max_tool_rounds", 3):
        return "tools"
    if state.get("output_format") == OutputFormat.JSON.value:
        return "structured"
    return "emit_answer"


def build_agent_graph():
    """Compile the LangGraph StateGraph for Agentic RAG + Tools + Structured Output."""
    builder = StateGraph(AgentState)
    builder.add_node("retrieve", retrieve_node)
    builder.add_node("prepare", prepare_node)
    builder.add_node("agent", agent_node)
    builder.add_node("tools", tools_node)
    builder.add_node("direct_stream", direct_stream_node)
    builder.add_node("emit_answer", emit_answer_node)
    builder.add_node("structured", structured_node)

    builder.add_conditional_edges(
        START,
        _route_start,
        {"retrieve": "retrieve", "prepare": "prepare"},
    )
    builder.add_edge("retrieve", "prepare")
    builder.add_conditional_edges(
        "prepare",
        _route_after_prepare,
        {
            "agent": "agent",
            "structured": "structured",
            "direct_stream": "direct_stream",
        },
    )
    builder.add_conditional_edges(
        "agent",
        _route_after_agent,
        {
            "tools": "tools",
            "structured": "structured",
            "emit_answer": "emit_answer",
        },
    )
    builder.add_edge("tools", "agent")
    builder.add_edge("direct_stream", END)
    builder.add_edge("emit_answer", END)
    builder.add_edge("structured", END)

    from app.memory import get_memory_store

    return builder.compile(checkpointer=MemorySaver(), store=get_memory_store())


agent_graph = build_agent_graph()


def _initial_state(
    *,
    question: str,
    model: ModelChoice | str,
    top_k: int,
    source: str | None,
    use_rag: bool,
    use_web_search: bool,
    use_code_tools: bool,
    output_format: OutputFormat | str,
    use_memory: bool = False,
    user_id: str = "default",
    max_tool_rounds: int = 3,
) -> AgentState:
    resolved_model = model.value if isinstance(model, ModelChoice) else str(model)
    resolved_format = output_format.value if isinstance(output_format, OutputFormat) else str(output_format)
    return {
        "question": question,
        "model": resolved_model,
        "top_k": top_k,
        "source": source,
        "user_id": (user_id or "default").strip() or "default",
        "use_rag": use_rag,
        "use_web_search": use_web_search,
        "use_code_tools": use_code_tools,
        "use_memory": use_memory,
        "output_format": resolved_format,
        "system_prompt": "",
        "matches": [],
        "messages": [],
        "tool_round": 0,
        "max_tool_rounds": max_tool_rounds,
        "streamed_live": False,
        "final_answer": None,
        "structured_answer": None,
    }


async def stream_agent_graph(
    *,
    question: str,
    model: ModelChoice = ModelChoice.FAST,
    top_k: int = 5,
    source: str | None = None,
    use_rag: bool = False,
    use_web_search: bool = False,
    use_code_tools: bool = False,
    use_memory: bool = False,
    output_format: OutputFormat = OutputFormat.MARKDOWN,
    session_id: str | None = None,
    user_id: str = "default",
) -> AsyncIterator[dict[str, Any]]:
    """Execute the compiled LangGraph workflow and yield custom UI events."""
    state = _initial_state(
        question=question,
        model=model,
        top_k=top_k,
        source=source,
        use_rag=use_rag,
        use_web_search=use_web_search,
        use_code_tools=use_code_tools,
        use_memory=use_memory,
        output_format=output_format,
        user_id=user_id,
    )
    thread_id = session_id.strip() if session_id and session_id.strip() else str(uuid4())
    async for chunk in agent_graph.astream(
        state,
        config={"configurable": {"thread_id": thread_id, "langgraph_user_id": state["user_id"]}},
        stream_mode="custom",
    ):
        if isinstance(chunk, dict):
            yield chunk


async def run_agent_structured(
    *,
    question: str,
    model: ModelChoice = ModelChoice.FAST,
    top_k: int = 5,
    source: str | None = None,
    use_rag: bool = False,
    use_web_search: bool = False,
    use_code_tools: bool = False,
    use_memory: bool = False,
    session_id: str | None = None,
    user_id: str = "default",
) -> StructuredAnswer:
    """Invoke the compiled LangGraph workflow in structured JSON mode."""
    state = _initial_state(
        question=question,
        model=model,
        top_k=top_k,
        source=source,
        use_rag=use_rag,
        use_web_search=use_web_search,
        use_code_tools=use_code_tools,
        use_memory=use_memory,
        output_format=OutputFormat.JSON,
        user_id=user_id,
    )
    thread_id = session_id.strip() if session_id and session_id.strip() else str(uuid4())
    result = await agent_graph.ainvoke(
        state,
        config={"configurable": {"thread_id": thread_id, "langgraph_user_id": state["user_id"]}},
    )
    payload = result.get("structured_answer")
    if not payload:
        raise RuntimeError("LangGraph did not produce a structured_answer payload.")
    return StructuredAnswer.model_validate(payload)


def describe_agent_graph() -> dict[str, Any]:
    """Return node, edge, and Mermaid representation of the compiled LangGraph."""
    drawable = agent_graph.get_graph()
    return {
        "nodes": list(drawable.nodes.keys()),
        "edges": [
            {"source": e.source, "target": e.target, "conditional": bool(e.conditional)}
            for e in drawable.edges
        ],
        "mermaid": drawable.draw_mermaid(),
    }
