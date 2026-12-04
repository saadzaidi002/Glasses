"""Send the app to the Hugging Face Space. Needs `hf auth login` and a built frontend (app/static).

Usage: python deploy/huggingface/push.py <user>/<space-name>
Only the files listed here are uploaded, so .env and other private files never are.
"""
import shutil
import sys
import tempfile
from pathlib import Path

from huggingface_hub import HfApi

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
repo = sys.argv[1]

if not (ROOT / "app" / "static" / "index.html").is_file():
    sys.exit("Build the frontend first: npm --prefix frontend run build")

with tempfile.TemporaryDirectory() as folder:
    out = Path(folder)
    shutil.copytree(ROOT / "app", out / "app", ignore=shutil.ignore_patterns("__pycache__"))
    (out / "scripts").mkdir()
    shutil.copy(ROOT / "scripts" / "setup_local_model.py", out / "scripts")
    for name in ("app.py", "README.md", "requirements.txt"):
        shutil.copy(HERE / name, out)
    api = HfApi()
    if not api.repo_exists(repo, repo_type="space"):
        api.create_repo(repo, repo_type="space", space_sdk="gradio", space_hardware="zero-a10g")
    api.upload_folder(repo_id=repo, repo_type="space", folder_path=folder, commit_message="Deploy memory glasses",
                      delete_patterns="*")
print(f"Pushed to https://huggingface.co/spaces/{repo}")
