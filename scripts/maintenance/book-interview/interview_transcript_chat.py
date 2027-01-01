"""Submit an explicitly authorized chat instruction to a local TEST production session."""
import argparse
import json
import re
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener, ProxyHandler


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--session-file", required=True, type=argparse.FileType("r"))
    parser.add_argument("--subject", required=True)
    parser.add_argument("--text", required=True)
    parser.add_argument("--segment")
    parser.add_argument("--original")
    parser.add_argument("--spelling")
    parser.add_argument("--wait-seconds", type=int, default=0)
    options = parser.parse_args()
    origin = options.session_file.readline().strip()
    url = urlsplit(origin)
    if (url.scheme != "http" or url.hostname != "127.0.0.1" or not url.port or url.username
            or url.query or url.fragment or not re.fullmatch(r"/[A-Za-z0-9_-]{32,}/", url.path)):
        parser.error("運営用MacのTESTセッションを選んでください。")
    client = build_opener(ProxyHandler({}), NoRedirect())

    def request(route, data=None):
        response = client.open(Request(origin + route, data=json.dumps(data, ensure_ascii=False).encode() if data is not None else None,
                                       headers={"Content-Type":"application/json"}), timeout=20)
        with response:
            return json.load(response)

    try:
        state = request("state")
        if not state.get("transcriptConfirmation") or state.get("caseLabel") != options.subject:
            parser.error("対象者とTESTの文字起こし確定が一致しません。")
        directive = {"kind": "チャット指示", "name": "制作チャットの指示", "text": options.text}
        correction = [options.segment, options.original, options.spelling]
        if any(correction):
            if not all(correction):
                parser.error("発言番号・元の語句・確定表記をすべて指定してください。")
            directive["correction"] = dict(zip(("id", "term", "value"), correction))
        request("gate-material", directive)
        request("gate-scan", {})
        print("指示をTEST案件に保存し、再照合を開始しました。", flush=True)
        deadline = time.monotonic() + min(max(options.wait_seconds, 0), 120)
        while time.monotonic() < deadline:
            time.sleep(1)
            state = request("state")
            if not state["running"]:
                result = state["transcriptConfirmation"]
                change = next((item for item in result["changes"] if item["id"] == options.segment
                               and item["term"] == options.original), None)
                print(json.dumps({"状態": result["status"], "反映": change,
                                  "残りの表記確認": sum(not item["answer"] for item in result["issues"]),
                                  "エラー": state.get("error")}, ensure_ascii=False))
                break
    except HTTPError as error:
        detail = json.load(error)
        parser.error(detail.get("error", "指示の保存または再照合を開始できませんでした。"))
    except OSError:
        parser.error("TESTの制作画面に接続できませんでした。")


if __name__ == "__main__":
    main()
