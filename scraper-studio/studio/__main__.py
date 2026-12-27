import argparse
import os
import threading
import webbrowser

def main():
    parser = argparse.ArgumentParser(description="Scraper Studio – local visual editor")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-open", action="store_true", help="Do not launch the Studio interface automatically")
    parser.add_argument("--headless", action="store_true", help="Run the separate Selenium Chrome without a window")
    args = parser.parse_args()
    os.environ["STUDIO_PORT"] = str(args.port)
    if args.headless:
        os.environ["STUDIO_HEADLESS"] = "1"
    import uvicorn
    from .server import create_app
    url = f"http://127.0.0.1:{args.port}"
    if not args.no_open:
        threading.Timer(1.0, lambda: webbrowser.open(url)).start()
    uvicorn.run(create_app(), host="127.0.0.1", port=args.port, log_level="info")

if __name__ == "__main__":
    main()
