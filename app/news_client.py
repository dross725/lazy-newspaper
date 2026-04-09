import os
from urllib.parse import urlencode

import httpx

NEWS_API_BASE_URL = "https://newsapi.org/v2/everything"


class NewsApiConfigError(RuntimeError):
    """Raised when the News API client is not configured correctly."""


class NewsApiRequestError(RuntimeError):
    """Raised when News API returns an error or cannot be reached."""


def get_news_api_key() -> str:
    api_key = os.getenv("NEWSAPI_KEY")
    if not api_key:
        raise NewsApiConfigError(
            "Missing NEWSAPI_KEY. Add it to your environment before using the news endpoint."
        )
    return api_key


def build_article_text(article: dict) -> str:
    parts = [
        article.get("title", "").strip(),
        article.get("description", "").strip(),
        article.get("content", "").strip(),
    ]
    return "\n\n".join(part for part in parts if part)


async def fetch_articles(query: str, page_size: int = 5) -> list[dict[str, str | None]]:
    params = urlencode(
        {
            "q": query,
            "language": "en",
            "sortBy": "publishedAt",
            "pageSize": page_size,
        }
    )
    url = f"{NEWS_API_BASE_URL}?{params}"
    headers = {"X-Api-Key": get_news_api_key()}

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(url, headers=headers)
            response.raise_for_status()
            payload = response.json()
    except httpx.HTTPStatusError as exc:
        detail = exc.response.text
        raise NewsApiRequestError(
            f"News API request failed ({exc.response.status_code}): {detail}"
        ) from exc
    except httpx.RequestError as exc:
        raise NewsApiRequestError(f"News API request failed: {exc}") from exc

    if payload.get("status") != "ok":
        raise NewsApiRequestError(payload.get("message", "News API returned an error."))

    articles = []
    for article in payload.get("articles", []):
        title = article.get("title", "").strip()
        article_text = build_article_text(article)
        if not title or not article_text:
            continue

        source = article.get("source") or {}
        articles.append(
            {
                "title": title,
                "source": source.get("name", "Unknown source"),
                "description": article.get("description", "").strip(),
                "url": article.get("url", "").strip(),
                "image_url": article.get("urlToImage"),
                "published_at": article.get("publishedAt"),
                "article_text": article_text,
            }
        )

    return articles
