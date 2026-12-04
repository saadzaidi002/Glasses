"""Run the website so the glasses can reach it over the local Wi-Fi.

Prints the two firmware lines to change, then starts the server.
Only use it on a network you trust: the traffic is plain http.
"""
import os
import socket
import sys
from pathlib import Path

import uvicorn
from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parent.parent
PORT = 8080
os.chdir(ROOT)
sys.path.insert(0, str(ROOT))

with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
    probe.connect(("8.8.8.8", 80))  # picks the network card; nothing is sent
    address = probe.getsockname()[0]

settings = dotenv_values(".env")
print("\nChange these two lines in memory_glasses.ino, then upload it:\n")
print(f'const char* SERVER_URL = "http://{address}:{PORT}/upload";')
print(f'const char* DEVICE_KEY = "{settings.get("DEVICE_KEY", "")}";')
if settings.get("VISION_PROVIDER") != "local" and not settings.get("ANTHROPIC_API_KEY"):
    print("\nWARNING: ANTHROPIC_API_KEY is empty in .env, so no items will be saved (HTTP 502).")
print(f"\nDashboard on this PC: http://localhost:{PORT}\n")

uvicorn.run("app.main:create_app", factory=True, host="0.0.0.0", port=PORT, env_file=".env")
