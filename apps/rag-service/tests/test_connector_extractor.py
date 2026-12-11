import httpx
import pytest
from app.services.connector_extractor import (
    extract_gdrive_files,
    extract_notion_pages,
    notion_blocks_to_markdown,
)


def test_notion_blocks_to_markdown_formats_structure():
    blocks = [
        {"type": "heading_1", "heading_1": {"rich_text": [{"plain_text": "Security Runbook"}]}},
        {"type": "paragraph", "paragraph": {"rich_text": [{"plain_text": "Always rotate keys."}]}},
        {"type": "bulleted_list_item", "bulleted_list_item": {"rich_text": [{"plain_text": "Audit monthly"}]}},
        {"type": "to_do", "to_do": {"checked": True, "rich_text": [{"plain_text": "Enable RBAC"}]}},
        {"type": "code", "code": {"language": "bash", "rich_text": [{"plain_text": "pnpm test"}]}},
    ]
    md = notion_blocks_to_markdown(blocks)
    assert "# Security Runbook" in md
    assert "Always rotate keys." in md
    assert "- Audit monthly" in md
    assert "- [x] Enable RBAC" in md
    assert "```bash\npnpm test\n```" in md


@pytest.mark.anyio
async def test_extract_notion_pages_with_mocked_transport():
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/databases/db-1/query"):
            return httpx.Response(
                200,
                json={
                    "results": [
                        {
                            "id": "page-1",
                            "url": "https://notion.so/page1",
                            "properties": {
                                "Name": {"type": "title", "title": [{"plain_text": "Architecture FAQ"}]}
                            },
                        }
                    ]
                },
            )
        if request.url.path.endswith("/blocks/page-1/children"):
            return httpx.Response(
                200,
                json={
                    "results": [
                        {"type": "paragraph", "paragraph": {"rich_text": [{"plain_text": "Hybrid RRF body."}]}}
                    ]
                },
            )
        return httpx.Response(404)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        pages = await extract_notion_pages("ntn_secret_token_123", database_id="db-1", client=client)

    assert len(pages) == 1
    assert pages[0]["title"] == "Architecture FAQ"
    assert pages[0]["markdown"] == "Hybrid RRF body."


@pytest.mark.anyio
async def test_extract_gdrive_files_exports_docs_and_sheets():
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/drive/v3/files":
            return httpx.Response(
                200,
                json={
                    "files": [
                        {
                            "id": "gdoc-1",
                            "name": "Engineering Handbook",
                            "mimeType": "application/vnd.google-apps.document",
                            "webViewLink": "https://docs.google.com/document/d/gdoc-1",
                        },
                        {
                            "id": "gsheet-1",
                            "name": "Budget",
                            "mimeType": "application/vnd.google-apps.spreadsheet",
                            "webViewLink": "https://docs.google.com/spreadsheets/d/gsheet-1",
                        },
                    ]
                },
            )
        if "/files/gdoc-1/export" in request.url.path:
            return httpx.Response(200, text="# Engineering Handbook\n\nWelcome.")
        if "/files/gsheet-1/export" in request.url.path:
            return httpx.Response(200, text="Item,Cost\nOpenAI,25\nRedis,0")
        return httpx.Response(404)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        pages = await extract_gdrive_files("ya29.mock_access_token", "folder-123", client=client)

    assert len(pages) == 2
    assert pages[0]["title"] == "Engineering Handbook"
    assert "# Engineering Handbook" in pages[0]["markdown"]
    assert "| Item | Cost |" in pages[1]["markdown"]

