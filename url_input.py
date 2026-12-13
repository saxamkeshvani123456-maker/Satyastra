from contextlib import contextmanager
import ipaddress
import re
import socket
from urllib.parse import urljoin, urlparse

import requests
import trafilatura
from bs4 import BeautifulSoup


MAX_BYTES = 5 * 1024 * 1024
REQUEST_TIMEOUT = (5, 15)

HEADERS = {
    "User-Agent": "Satyastra/1.0 (article text extraction)"
}

# These headings commonly mark end matter rather than the article body.
END_MATTER_HEADINGS = {
    "references",
    "external links",
    "further reading",
    "explanatory notes",
    "notes",
}


def _public_address(url):
    """Check all answers and select one literal address for the actual socket."""
    try:
        parsed = urlparse(url)
        host = (parsed.hostname or "").rstrip(".").lower()
        if (parsed.scheme not in ("http", "https") or not host or parsed.username is not None
                or parsed.port not in (None, 80, 443) or host == "localhost"
                or host.endswith(".localhost") or "%" in host or "\\" in url):
            return None
        rows = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80),
                                  type=socket.SOCK_STREAM)
        addresses = [ipaddress.ip_address(row[4][0]) for row in rows]
        for ip in addresses:
            if (not ip.is_global or ip.is_multicast or ip.is_reserved
                    or (ip.version == 6 and (ip.ipv4_mapped or ip.sixtofour or ip.teredo))):
                return None
        return str(next((ip for ip in addresses if ip.version == 4), addresses[0])) if addresses else None
    except (OSError, ValueError, TypeError, OverflowError):
        return None


def validate_url(url):
    return bool(_public_address(url))


class PublicAdapter(requests.adapters.HTTPAdapter):
    def build_connection_pool_key_attributes(self, request, verify, cert=None):
        host, options = super().build_connection_pool_key_attributes(request, verify, cert)
        address = _public_address(request.url)
        if not address:
            raise ArticleError("Invalid, unreachable or unsafe webpage address.")
        parts = urlparse(request.url)
        request.headers["Host"] = parts.netloc
        if parts.scheme == "https":
            options.update(server_hostname=parts.hostname, assert_hostname=parts.hostname)
        host["host"] = address
        return host, options


@contextmanager
def _public_get(url, **kwargs):
    # No implicit environment proxy, credentials or shared cookies for submitted links.
    with requests.Session() as session:
        session.trust_env = False
        adapter = PublicAdapter()
        session.mount("https://", adapter)
        session.mount("http://", adapter)
        with session.get(url, **kwargs) as response:
            yield response


def _read_limited_response(response, max_bytes=MAX_BYTES):
    """Read at most max_bytes from a response, including when Content-Length is absent."""
    content_length = response.headers.get("Content-Length")

    if content_length:
        try:
            if int(content_length) > max_bytes:
                raise ArticleError("Webpage is too large (limit: 5 MB).")
        except ValueError as error:
            if str(error).startswith("Webpage is too large"):
                raise
            # Invalid Content-Length: continue enforcing the streaming limit.

    chunks = []
    total_bytes = 0

    for chunk in response.iter_content(chunk_size=8192):
        if not chunk:
            continue

        total_bytes += len(chunk)
        if total_bytes > max_bytes:
            raise ArticleError("Webpage is too large (limit: 5 MB).")

        chunks.append(chunk)

    return b"".join(chunks)


def _clean_article_text(article_text):
    if not article_text:
        return ""

    # Stop before end-matter headings that appear on their own line.
    lines = article_text.splitlines()
    kept_lines = []

    for line in lines:
        heading = line.strip().strip(" =:#*").casefold()

        if heading in {
            "see also",
            "references",
            "external links",
            "further reading",
            "explanatory notes",
            "notes",
        }:
            break

        kept_lines.append(line)

    article_text = "\n".join(kept_lines)

    # Remove inline citation markers such as [1] and [23].
    article_text = re.sub(r"\[(?:\d+|[a-z])\]", "", article_text)

    # Normalize whitespace.
    article_text = re.sub(r"[ \t]+\n", "\n", article_text)
    article_text = re.sub(r"\n{3,}", "\n\n", article_text)

    return article_text.strip()


def normalize_article_url(url):
    """Accept a plain URL or one copied with Markdown-escaped punctuation."""
    url = url.strip()
    return re.sub(r"\\([:.])", r"\1", url) if re.match(r"^https?\\?://", url, re.I) else url


class ArticleError(ValueError):
    """A URL extraction diagnostic with no user or provider data."""


def _download_html(url):
    from scam_checker import suspicious_urls

    original = urlparse(url)
    seen = set()
    for _ in range(5):
        current = urlparse(url)
        if current.scheme not in {"https", "http"}:
            raise ArticleError("Use a public HTTP or HTTPS article address.")
        if (current.scheme, current.hostname, current.port) != (original.scheme, original.hostname, original.port):
            raise ArticleError("The page redirects to another origin. Check the final address before entering it directly.")
        if url in seen:
            raise ArticleError("The website returned a redirect loop.")
        seen.add(url)
        with _public_get(
            url,
            headers=HEADERS,
            timeout=REQUEST_TIMEOUT,
            allow_redirects=False,
            stream=True,
        ) as response:
            if response.status_code in {301, 302, 303, 307, 308}:
                location = response.headers.get("Location")
                if not location:
                    raise ArticleError("The website redirected without a destination.")
                url = urljoin(url, location)
                if suspicious_urls(url):
                    raise ArticleError("The redirect destination triggered a link warning.")
                continue

            response.raise_for_status()

            content_type = response.headers.get("Content-Type", "").lower()
            if "text/html" not in content_type and "application/xhtml+xml" not in content_type:
                raise ArticleError("This URL does not return an HTML webpage.")

            raw_html = _read_limited_response(response)

            # Requests may not know the encoding until response headers are read.
            encoding = response.encoding or "utf-8"
            return raw_html.decode(encoding, errors="replace"), url
    raise ArticleError("The website returned too many redirects.")


def extract_article(url, *, metadata=None):
    """Download a webpage and extract its main article."""
    try:
        html, url = _download_html(normalize_article_url(url))
        soup = BeautifulSoup(html, "html.parser")
        if metadata is not None:
            from evidence_context import article_date
            metadata.update(published_date=article_date(soup), resolved_url=url)
            modified = article_date(soup, modified=True)
            if modified:
                metadata["modified_date"] = modified
        host = urlparse(url).hostname
        if host in {"pib.gov.in", "www.pib.gov.in"}:
            body = soup.select_one("#pibReleaseBody")
            heading = soup.select_one(".event-heading-background h1")
            if body and heading:
                title = heading.get_text(" ", strip=True)
                paragraphs = [p.get_text(" ", strip=True) for p in body.find_all("p")]
                article = _clean_article_text("\n".join(paragraphs))
                if title and article:
                    subheading = soup.select_one(".event-heading-background h3")
                    parts = [title]
                    if subheading:
                        parts.append(subheading.get_text(" ", strip=True))
                    parts.append(article)
                    return title, "\n".join(parts), None

        title_tag = soup.find("title")
        title = (
            title_tag.get_text(" ", strip=True)
            if title_tag
            else "Untitled webpage"
        )

        # Prefer extracting the main article, not navigation and page chrome.
        article_text = trafilatura.extract(
            html,
            url=url,
            include_comments=False,
            include_tables=False,
            favor_precision=True,
            output_format="txt",
        )

        # Fallback when Trafilatura cannot identify an article.
        if not article_text or not article_text.strip():
            for tag in soup(
                [
                    "script", "style", "nav", "footer", "header",
                    "aside", "form", "noscript", "svg",
                ]
            ):
                tag.decompose()

            main = soup.find("article") or soup.find("main") or soup.body
            if main:
                article_text = main.get_text("\n", strip=True)

        article_text = _clean_article_text(article_text)

        if not article_text:
            return title, None, "No readable article text found on this webpage."

        return title, article_text, None

    except requests.Timeout:
        return None, None, "The webpage took too long to respond. Please try again."
    except requests.HTTPError as error:
        return None, None, f"The website returned HTTP {error.response.status_code}."
    except requests.exceptions.SSLError:
        return None, None, "Could not verify the website's secure connection."
    except requests.RequestException:
        return None, None, "Could not reach the website. Check the network connection and try again."
    except ArticleError as error:
        return None, None, str(error)
    except Exception:
        return None, None, "Could not extract readable text from this webpage."


def main():
    url = input("Enter article or webpage URL: ").strip()

    title, text, error = extract_article(url)

    if error:
        print(f"\nError: {error}")
        return

    print("\n--- Article Title ---")
    print(title)

    print("\n--- Source URL ---")
    print(url)

    print("\n--- Extracted Article Text ---")
    print(text)


if __name__ == "__main__":
    main()
