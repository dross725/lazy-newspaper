import json
import os

from groq import Groq

DEFAULT_MODEL = "llama-3.1-8b-instant"


class GroqConfigError(RuntimeError):
    """Raised when the Groq client is not configured correctly."""


def get_groq_client() -> Groq:
    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        raise GroqConfigError(
            "Missing GROQ_API_KEY. Add it to your environment before using the summarize endpoint."
        )
    return Groq(api_key=api_key)


def summarize_article(
    article_text: str,
    tone: str = "clear and concise",
    instructions: str = "",
) -> dict[str, str]:
    client = get_groq_client()
    model = os.getenv("GROQ_MODEL", DEFAULT_MODEL)

    system_prompt = (
        "You are a summarization assistant. Read long-form news articles and produce concise, "
        "structured summaries that capture the essential points without unnecessary detail. "
        "Always return a compact JSON object with exactly these keys: "
        '"headline", "summary", and "angle". '
        "The headline should be short, factual, and compelling. "
        "The summary should be easy to scan and may use short sections or "
        "bullet-style line breaks, but it must be returned as a single JSON "
        "string value under the summary key. "
        "The angle should be one short sentence describing the most "
        "interesting framing or takeaway. "
        "Keep the output factual, avoid speculation, and highlight important "
        "figures, dates, or statistics when useful."
    )

    extra = ""
    if instructions.strip():
        extra = (
            "\n\nEditor instructions (follow when compatible with factual accuracy; "
            "do not invent facts):\n"
            f"{instructions.strip()}\n"
        )

    user_prompt = (
        f"Tone: {tone}\n"
        "Summarize the following article text.\n"
        "Return JSON only with the required keys."
        f"{extra}\n\n"
        f"{article_text}"
    )

    completion = client.chat.completions.create(
        model=model,
        temperature=0.3,
        response_format={"type": "json_object"},
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    )

    payload = completion.choices[0].message.content or "{}"

    try:
        result = json.loads(payload)
    except json.JSONDecodeError:
        return {
            "headline": "Article summary",
            "summary": payload.strip() or "No summary returned.",
            "angle": "No angle returned.",
            "model": model,
        }

    if isinstance(result, dict):
        headline = str(result.get("headline") or "").strip()
        summary = str(result.get("summary") or "").strip()
        angle = str(result.get("angle") or "").strip()

        if not summary:
            overview = str(result.get("overview") or "").strip()
            takeaway = str(result.get("takeaway") or "").strip()
            key_points = result.get("key_points")

            bullet_lines: list[str] = []
            if isinstance(key_points, dict):
                for key, value in key_points.items():
                    label = str(key).replace("_", " ").strip().title()
                    text = str(value).strip()
                    if text:
                        bullet_lines.append(f"- {label}: {text}")
            elif isinstance(key_points, list):
                for item in key_points:
                    text = str(item).strip()
                    if text:
                        bullet_lines.append(f"- {text}")
            elif key_points:
                text = str(key_points).strip()
                if text:
                    bullet_lines.append(f"- {text}")

            summary_parts = [part for part in [overview, "\n".join(bullet_lines), takeaway] if part]
            summary = "\n\n".join(summary_parts).strip()
            if not headline:
                headline = overview or "Article summary"
            if not angle:
                angle = takeaway or "Key developments and implications."

        return {
            "headline": headline or "Article summary",
            "summary": summary or "No summary returned.",
            "angle": angle or "No angle returned.",
            "model": model,
        }

    return {
        "headline": "Article summary",
        "summary": str(result).strip() or "No summary returned.",
        "angle": "No angle returned.",
        "model": model,
    }
