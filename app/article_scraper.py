import ipaddress
import re
import socket
from html import unescape
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

MAX_HTML_BYTES = 2 * 1024 * 1024
MAX_TEXT_CHARS = 50_000
FETCH_TIMEOUT = 18
MAX_REDIRECTS = 5


class ScrapeError(Exception):
    """Raised when a URL is unsafe or the page cannot be scraped."""


def _assert_url_safe_for_fetch(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ScrapeError("Only http and https URLs are allowed.")
    host = parsed.hostname
    if not host:
        raise ScrapeError("Invalid URL.")
    host_l = host.lower()
    if host_l in ("localhost", "0.0.0.0") or host_l.endswith(".local"):
        raise ScrapeError("This host is not allowed.")
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise ScrapeError(f"Could not resolve host: {exc}") from exc
    for info in infos:
        addr = info[4][0]
        try:
            ip = ipaddress.ip_address(addr)
        except ValueError:
            continue
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved:
            raise ScrapeError("Private or local addresses are not allowed.")
        if ip.version == 4 and str(ip) == "169.254.169.254":
            raise ScrapeError("This address is not allowed.")


async def _fetch_html(url: str) -> str:
    """Fetch URL content, validating the destination after every redirect hop."""
    headers = {
        "User-Agent": "Mozilla/5.0 (compatible; LazyNewspaper/1.0)",
        "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
    }
    async with httpx.AsyncClient(follow_redirects=False, timeout=FETCH_TIMEOUT) as client:
        for _ in range(MAX_REDIRECTS + 1):
            _assert_url_safe_for_fetch(url)
            try:
                response = await client.get(url, headers=headers)
            except httpx.RequestError as exc:
                raise ScrapeError(f"Could not fetch page: {exc}") from exc

            if response.is_redirect:
                location = response.headers.get("location", "")
                if not location:
                    raise ScrapeError("Redirect with no Location header.")
                url = urljoin(str(response.url), location)
                continue

            if response.is_error:
                raise ScrapeError(f"Page returned HTTP {response.status_code}.")

            raw = response.content
            if len(raw) > MAX_HTML_BYTES:
                raise ScrapeError("Page is too large to process.")
            charset = response.encoding or "utf-8"
            return raw.decode(charset, errors="replace")

    raise ScrapeError("Too many redirects.")


_WS_RE = re.compile(r"[ \t]+")
_BLANK_LINES_RE = re.compile(r"\n{3,}")


def _html_to_article_text(html: str) -> tuple[str | None, str, bool]:
    soup = BeautifulSoup(html, "html.parser")
    title_tag = soup.find("title")
    title = unescape(title_tag.get_text(strip=True)) if title_tag else None

    for tag in soup(["script", "style", "noscript", "svg", "template"]):
        tag.decompose()

    root = soup.find("article") or soup.find("main") or soup.body
    if root is None:
        root = soup

    chunks: list[str] = []
    for element in root.find_all(["p", "h1", "h2", "h3", "h4", "li"]):
        text = element.get_text(separator=" ", strip=True)
        if text:
            chunks.append(text)

    if not chunks:
        text = root.get_text(separator="\n", strip=True)
    else:
        text = "\n\n".join(chunks)

    text = unescape(text).replace("\r\n", "\n")
    lines = [_WS_RE.sub(" ", line).strip() for line in text.split("\n")]
    text = "\n".join(line for line in lines if line)
    text = _BLANK_LINES_RE.sub("\n\n", text).strip()

    truncated = False
    if len(text) > MAX_TEXT_CHARS:
        text = text[:MAX_TEXT_CHARS].rsplit("\n", 1)[0].strip()
        truncated = True

    return title, text, truncated


async def scrape_article_url(url: str) -> tuple[str | None, str, bool]:
    """
    Fetch a public HTTP(S) URL and return (title, plain_text, truncated).

    Raises ScrapeError on unsafe URL, network errors, or unusable content.
    """
    normalized = url.strip()
    html = await _fetch_html(normalized)
    title, text, truncated = _html_to_article_text(html)
    if len(text) < 80:
        raise ScrapeError(
            "Very little text was extracted. The site may require "
            "JavaScript or block automated access."
        )
    return title, text, truncated
