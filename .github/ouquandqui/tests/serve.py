"""Serve only the public app at its future Pages path for browser tests."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory

app = Path(__file__).resolve().parents[3] / 'ouquandqui'
with TemporaryDirectory() as folder:
    site = Path(folder) / 'applications'
    site.mkdir()
    (site / 'ouquandqui').symlink_to(app, target_is_directory=True)
    handler = partial(SimpleHTTPRequestHandler, directory=folder)
    with ThreadingHTTPServer(('127.0.0.1', 4173), handler) as server:
        server.serve_forever()
