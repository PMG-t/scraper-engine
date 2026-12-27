"""Optional actual Chrome/engine integration check. Run from scraper-studio after installing dependencies."""
import json
import re
import subprocess
import sys
import time
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
PORT = 8766
BASE = f"http://127.0.0.1:{PORT}"

def request(path, data=None, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["X-Studio-Token"] = token
    req = Request(BASE + path, headers=headers, data=None if data is None else json.dumps(data).encode())
    with urlopen(req, timeout=100) as response:
        return response.read()

def api(path, data=None, token=None):
    return json.loads(request("/api/" + path, data, token))

def main():
    process = subprocess.Popen([sys.executable, "-m", "studio", "--headless", "--no-open", "--port", str(PORT)], cwd=ROOT)
    try:
        for i in range(50):
            try:
                html = request("/").decode()
                break
            except OSError:
                time.sleep(.2)
        else:
            raise RuntimeError("Server did not start")
        token = re.search(r'name="studio-token" content="([^"]+)"', html).group(1)
        graph = json.loads((ROOT / "examples/pagination.studio.json").read_text())
        api("run", {"graph": graph, "mode": "pipeline", "trusted": True}, token)
        for _ in range(180):
            state = api("state", token=token)
            if not state["busy"]:
                break
            time.sleep(.5)
        assert not state["busy"], "Run timed out"
        assert not state["error"], state["error"]
        assert state["results"]["node_05"] == ["Field Notes", "Atlas desk lamp", "Studio chair", "Mono shelf"], state["results"]
        assert state["browser"]["image"], "No real browser screenshot"
        picked = api("picker/validate", {"xpath": "//h2[@class='product-title']"}, token)
        assert picked["validation"]["count"] == 1, picked
        api("browser/close", {}, token)
        print("PASS: real Chrome, scraper-engine operations, pagination, XPath Picker, screenshot")
    finally:
        process.terminate()
        try:
            process.wait(15)
        except subprocess.TimeoutExpired:
            process.kill()

if __name__ == "__main__":
    main()
