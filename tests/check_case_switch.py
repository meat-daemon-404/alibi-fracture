"""Optional offline browser regression. Build with pnpm build, then run
python3 tests/check_case_switch.py with Python Playwright and Chromium installed.
"""
import json
import os
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

DIST = Path(__file__).resolve().parents[1] / "dist"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def save(page, case):
    return page.evaluate(
        "id => JSON.parse(localStorage.getItem('af_session_v2_case_' + id))", case
    )


def send(page):
    with page.expect_request("**/api/interrogate"):
        page.locator("textarea.interrogate-input").fill("你还记得当天夜里的天气吗？")
        page.get_by_role("button", name="发问", exact=True).click()


def finish_reply(page, pending):
    with page.expect_response("**/api/interrogate") as response:
        pending.pop(0).fulfill(json={"content": json.dumps({"reply": "我只记得那天晚上天气很冷。"})})
    assert response.value.ok and response.value.json()["content"]
    # Allow React to commit the response and flush passive persistence effects.
    page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")


def check(page, host, scenario):
    pending = []
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))

    def intercept(route):
        url = route.request.url
        if url == host + "/api/health":
            route.fulfill(json={"serverLlmAvailable": True})
        elif url == host + "/api/interrogate":
            pending.append(route)  # Finish only after the player has changed sessions.
        elif url.startswith(host + "/"):
            route.continue_()
        else:
            route.abort()

    page.route("**/*", intercept)
    page.set_default_timeout(5000)
    page.goto(host + "/")
    page.get_by_text("魔搭服务端实时 LLM").first.wait_for()
    original = save(page, "observatory")
    demo = scenario.startswith("demo")
    if demo:
        page.get_by_role("button", name="10秒看裂隙").click()
        page.wait_for_function("JSON.parse(localStorage.af_session_v2_case_observatory).turn === 1")
    else:
        send(page)

    if scenario == "demo-complete":
        page.wait_for_function("JSON.parse(localStorage.af_session_v2_case_observatory).turn === 2")
        assert not errors, errors
        return
    if scenario.endswith("reset"):
        page.get_by_role("button", name="重开本案").first.click()
        target = "observatory"
    else:
        page.get_by_role("button", name="切换案件").click()
        page.get_by_role("button", name="切换进入此案审讯室").first.click()
        page.get_by_role("button", name="CASE-AF-2115").wait_for()
        target = "auction"
    initial = save(page, target)
    assert initial and initial["turn"] == 0

    field = page.locator("textarea.interrogate-input")
    if scenario == "reply-new-send":
        assert field.is_enabled()
        send(page)
    if demo:
        # The second scripted scene normally runs after 1100 ms.
        page.wait_for_timeout(1400)
    else:
        finish_reply(page, pending)
        assert save(page, "observatory") == original, "Canceled question consumed a turn"
    assert save(page, target) == initial, "Stale result modified the new session"
    if scenario == "reply-new-send":
        assert not field.is_enabled(), "Stale reply unlocked an unrelated live question"
        finish_reply(page, pending)
        page.wait_for_function("JSON.parse(localStorage.af_session_v2_case_auction).deltaLogs.length === 1")
        assert field.is_enabled() and save(page, target)["turn"] == 1
    assert not errors, errors


def main():
    assert (DIST / "index.html").is_file(), "Run pnpm build first"
    handler = partial(QuietHandler, directory=str(DIST))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as http, sync_playwright() as pw:
        threading.Thread(target=http.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.getenv("TEST_CHROMIUM") or None)
        try:
            for scenario in ("demo-switch", "demo-reset", "reply-switch", "reply-reset",
                             "reply-new-send", "demo-complete"):
                page = browser.new_page(viewport={"width": 1440, "height": 900})
                try:
                    check(page, f"http://127.0.0.1:{http.server_port}", scenario)
                    print(scenario, "OK")
                finally:
                    page.close()
        finally:
            browser.close()
            http.shutdown()


if __name__ == "__main__":
    main()
