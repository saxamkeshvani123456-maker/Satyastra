import unittest
from unittest.mock import MagicMock, patch

from url_input import extract_article


def response(status, headers, html=b""):
    result = MagicMock(status_code=status, headers=headers, encoding="utf-8")
    result.__enter__.return_value = result
    result.iter_content.return_value = [html]
    return result


class ReleaseExtractionTests(unittest.TestCase):
    @patch("url_input._download_html", side_effect=ValueError("private diagnostic"))
    def test_unexpected_extraction_errors_do_not_expose_details(self, download):
        self.assertEqual(extract_article("https://example.org/"),
                         (None, None, "Could not extract readable text from this webpage."))

    @patch("url_input._public_get")
    def test_release_redirect_and_print_copy(self, get):
        base = "https://www.pib.gov.in/release?id=1"
        get.side_effect = [
            response(302, {"Location": "?id=1&lang=2"}),
            response(200, {"Content-Type": "text/html"},
                     b'<form><div class="event-heading-background"><h1>Headline</h1></div>'
                     b'<div id="pibReleaseBody"><p>Release text.</p></div>Print copy: Release text.</form>'),
        ]
        self.assertEqual(extract_article(base), ("Headline", "Headline\nRelease text.", None))
        self.assertEqual(get.call_count, 2)
        self.assertEqual(get.call_args.args[0], base + "&lang=2")

    @patch("url_input._public_get")
    def test_redirect_to_another_origin_stops_before_second_request(self, get):
        get.return_value = response(302, {"Location": "https://example.org/article"})
        _, _, error = extract_article("https://example.com/article")
        self.assertIn("another origin", error)
        get.assert_called_once()
