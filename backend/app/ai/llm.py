from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime, timezone
from enum import Enum
import inspect
import time
from typing import Any, Literal
from langchain_core.messages import BaseMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_core.output_parsers import StrOutputParser
from langchain_openai import ChatOpenAI
from pydantic import BaseModel, Field
from app.core.config import settings
from app.prompt import (
    DIRECT_SYSTEM_PROMPT,
    TOOLS_GUIDANCE,
    build_chat_prompt_template,
    build_structured_prompt,
)

SYSTEM_PROMPT = DIRECT_SYSTEM_PROMPT


class ModelChoice(str, Enum):
    FAST = "Fast"
    SLOW = "Slow"
    APINEX = "Apinex"


class OutputFormat(str, Enum):
    MARKDOWN = "markdown"
    JSON = "json"


class StructuredAnswer(BaseModel):
    title: str = Field(..., description="Short headline summarizing the answer")
    summary: str = Field(..., description="Direct 1-3 sentence executive answer")
    key_points: list[str] = Field(default_factory=list, description="Concise bullet takeaways")
    citations: list[str] = Field(default_factory=list, description="Sources or references used")
    confidence: Literal["high", "medium", "low"] = "medium"
    follow_up_questions: list[str] = Field(
        default_factory=list,
        description="2-3 helpful follow-up questions",
    )


@dataclass(frozen=True)
class ProviderConfig:
    provider: str
    base_url: str
    model: str
    env_var: str
    api_key_getter: Callable[[], str | None]


MODEL_CONFIGS: dict[ModelChoice, ProviderConfig] = {
    ModelChoice.FAST: ProviderConfig(
        provider="Groq",
        base_url="https://api.groq.com/openai/v1",
        model="openai/gpt-oss-20b",
        env_var="GROQ_API_KEY",
        api_key_getter=lambda: settings.GROQ_API_KEY,
    ),
    ModelChoice.SLOW: ProviderConfig(
        provider="Gemini",
        base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
        model="gemini-3.5-flash",
        env_var="GEMINI_API_KEY",
        api_key_getter=lambda: settings.GEMINI_API_KEY,
    ),
    ModelChoice.APINEX: ProviderConfig(
        provider="Apinex",
        base_url=settings.APINEX_BASE_URL,
        model=settings.APINEX_MODEL,
        env_var="APINEX_API_KEY",
        api_key_getter=lambda: settings.APINEX_API_KEY,
    ),
}


def choose_model(choice: ModelChoice | str = ModelChoice.FAST) -> ProviderConfig:
    """Resolve 'Fast' (Groq), 'Slow' (Gemini), or 'Apinex' to its provider configuration."""
    if isinstance(choice, ModelChoice):
        return MODEL_CONFIGS[choice]

    normalized = choice.strip().lower()
    if normalized == "fast":
        return MODEL_CONFIGS[ModelChoice.FAST]
    if normalized == "slow":
        return MODEL_CONFIGS[ModelChoice.SLOW]
    if normalized == "apinex":
        return MODEL_CONFIGS[ModelChoice.APINEX]

    raise ValueError(f"Unsupported model choice '{choice}'. Use 'Fast', 'Slow', or 'Apinex'.")


def _require_api_key(config: ProviderConfig) -> str:
    api_key = config.api_key_getter()
    if not api_key:
        raise RuntimeError(f"{config.env_var} is not configured in .env")
    return api_key


def get_chat_model(
    mode: ModelChoice | str = ModelChoice.FAST,
    streaming: bool = False,
) -> ChatOpenAI:
    """Build a LangChain ChatOpenAI instance for Fast (Groq), Slow (Gemini), or Apinex."""
    config = choose_model(mode)
    api_key = _require_api_key(config)
    extra_kwargs: dict[str, Any] = {}
    if config.provider == "Apinex":
        extra_kwargs["timeout"] = 20.0
        extra_kwargs["max_retries"] = 0
    return ChatOpenAI(
        model=config.model,
        api_key=api_key,
        base_url=config.base_url,
        temperature=0.3,
        max_tokens=2048,
        streaming=streaming,
        **extra_kwargs,
    )


def _with_runtime_clock(system_prompt: str | None = None) -> str:
    """Append the current live UTC timestamp to the system instruction."""
    now_utc = datetime.now(timezone.utc)
    clock_note = (
        "\n\nRuntime clock context:\n"
        f"- Current UTC time: {now_utc.strftime('%A, %B %d, %Y, %H:%M:%S UTC')}"
    )
    return f"{system_prompt or SYSTEM_PROMPT}{clock_note}"


def chat(
    question: str,
    mode: ModelChoice | str = ModelChoice.FAST,
    system_prompt: str | None = None,
) -> str:
    """Invoke a LangChain LCEL chain (Prompt | ChatOpenAI | StrOutputParser) synchronously."""
    chain = build_chat_prompt_template() | get_chat_model(mode, streaming=False) | StrOutputParser()
    return chain.invoke(
        {
            "system_instruction": _with_runtime_clock(system_prompt),
            "question": question,
        }
    )


async def create_chat_stream(
    question: str,
    mode: ModelChoice | str = ModelChoice.FAST,
    system_prompt: str | None = None,
) -> AsyncIterator[str]:
    """Stream tokens through a LangChain LCEL chain (Prompt | ChatOpenAI | StrOutputParser)."""
    chain = build_chat_prompt_template() | get_chat_model(mode, streaming=True) | StrOutputParser()
    raw_stream = chain.astream(
        {
            "system_instruction": _with_runtime_clock(system_prompt),
            "question": question,
        }
    )

    # Prime the first token so upstream auth/provider errors raise before HTTP 200 headers are sent
    first_chunk: str | None = None
    async for chunk in raw_stream:
        if chunk:
            first_chunk = chunk
            break

    async def _token_generator() -> AsyncIterator[str]:
        if first_chunk is not None:
            yield first_chunk
        async for chunk in raw_stream:
            if chunk:
                yield chunk

    return _token_generator()


async def chat_structured(
    question: str,
    mode: ModelChoice | str = ModelChoice.FAST,
    system_prompt: str | None = None,
) -> StructuredAnswer:
    """Invoke a LangChain LCEL structured-output chain returning a validated StructuredAnswer."""
    schema_hint = build_structured_prompt(_with_runtime_clock(system_prompt), StructuredAnswer.model_json_schema())
    structured_llm = get_chat_model(mode, streaming=False).with_structured_output(
        StructuredAnswer,
        method="json_mode",
    )
    chain = build_chat_prompt_template() | structured_llm
    return await chain.ainvoke(
        {
            "system_instruction": schema_hint,
            "question": question,
        }
    )


async def _execute_tool(tool_obj: Any, args: dict[str, Any]) -> str:
    result = await tool_obj.ainvoke(args) if inspect.iscoroutinefunction(getattr(tool_obj, "coroutine", None)) else tool_obj.invoke(args)
    return str(result)


async def run_with_tools(
    question: str,
    tools: list[Any],
    mode: ModelChoice | str = ModelChoice.FAST,
    system_prompt: str | None = None,
    max_rounds: int = 3,
    on_event: Callable[[dict[str, Any]], Awaitable[None]] | None = None,
) -> tuple[list[BaseMessage], str | None]:
    """Run LangChain tool-calling rounds and return (messages, final_answer_if_ready)."""
    base_instruction = f"{_with_runtime_clock(system_prompt)}{TOOLS_GUIDANCE}"
    messages: list[BaseMessage] = [
        SystemMessage(content=base_instruction),
        HumanMessage(content=question),
    ]
    if not tools:
        return messages, None

    tool_map = {t.name: t for t in tools}
    llm_with_tools = get_chat_model(mode, streaming=False).bind_tools(tools)
    final_answer: str | None = None

    for round_idx in range(max_rounds):
        ai_msg = await llm_with_tools.ainvoke(messages)
        tool_calls = getattr(ai_msg, "tool_calls", None) or []
        if not tool_calls:
            text = str(ai_msg.content or "").strip()
            if text:
                final_answer = text
            break

        messages.append(ai_msg)
        for call_idx, call in enumerate(tool_calls):
            name = call.get("name", "tool")
            args = call.get("args") or {}
            step_id = f"tool_{round_idx}_{call_idx}"
            arg_preview = args.get("query") or args.get("timezone_name") or ""
            label = f"Tool · {name}" + (f" ({str(arg_preview)[:40]})" if arg_preview else "")

            if on_event:
                await on_event({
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
                except Exception as exc:
                    output = f"Tool '{name}' failed: {exc}"

            if on_event:
                await on_event({
                    "type": "step",
                    "step": step_id,
                    "label": label,
                    "status": "completed",
                    "ms": round((time.perf_counter() - t0) * 1000),
                })

            messages.append(
                ToolMessage(
                    content=output,
                    tool_call_id=call.get("id") or f"call_{round_idx}_{call_idx}",
                    name=name,
                )
            )

    return messages, final_answer


async def stream_messages(
    messages: list[BaseMessage],
    mode: ModelChoice | str = ModelChoice.FAST,
) -> AsyncIterator[str]:
    """Stream text tokens from a prepared LangChain message list."""
    chain = get_chat_model(mode, streaming=True) | StrOutputParser()
    async for chunk in chain.astream(messages):
        if chunk:
            yield chunk


async def structured_from_messages(
    messages: list[BaseMessage],
    mode: ModelChoice | str = ModelChoice.FAST,
) -> StructuredAnswer:
    """Produce a validated StructuredAnswer from a prepared LangChain message list."""
    schema_hint = build_structured_prompt(
        str(messages[0].content) if messages and isinstance(messages[0], SystemMessage) else None,
        StructuredAnswer.model_json_schema(),
    )
    updated = [SystemMessage(content=schema_hint), *messages[1:]] if messages else [SystemMessage(content=schema_hint)]
    structured_llm = get_chat_model(mode, streaming=False).with_structured_output(
        StructuredAnswer,
        method="json_mode",
    )
    return await structured_llm.ainvoke(updated)
