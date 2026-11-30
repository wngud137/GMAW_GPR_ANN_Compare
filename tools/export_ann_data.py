"""Copy the team ANN's embedded weights and POD data verbatim from ANN_Copy/index.html into site/data/ann_model.js.
The JSON text is sliced out unchanged (no parsing / re-serialisation), so the values are byte-identical to the original page."""
import hashlib, json
from pathlib import Path
SRC = Path("/mnt/user-data/uploads/ANN_Copy/index.html")
EXPECTED_SHA = "e70e0ab9dfbace836e003793f705cdce0af645043dcca63fdc19c25b45935629"
raw = SRC.read_bytes()
sha = hashlib.sha256(raw).hexdigest()
assert sha == EXPECTED_SHA, sha
text = raw.decode("utf-8")
key = "const model="
start = text.index(key) + len(key)
end = min(i for i in (text.find(";\n", start), text.find(";\r\n", start)) if i >= 0)
blob = text[start:end]
m = json.loads(blob)                                     # parse only to check the structure
assert set(m) == {"x", "xm", "xs", "p", "mean", "modes"} and len(m["x"]) == 349
meta = {"source": "ANN_Copy/index.html (https://amph6580-coder.github.io/GMAW_ANN_Model/)", "source_sha256": sha, "source_bytes": len(raw),
        "model_json_sha256": hashlib.sha256(blob.encode("utf-8")).hexdigest(), "copied": "const model={...} text, unchanged"}
out = Path("/home/claude/web/site/data/ann_model.js")
out.write_text("window.ANN_MODEL = " + blob + ";\nwindow.ANN_SOURCE = " + json.dumps(meta) + ";\n", encoding="utf-8")
print(out, out.stat().st_size, meta["model_json_sha256"][:12])
