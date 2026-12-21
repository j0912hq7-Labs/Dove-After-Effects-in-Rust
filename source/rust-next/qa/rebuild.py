"""Rebuild the four Rust modules and the AE clock in a separate empty directory.

The default is a verifier. --stage reports changes without writing to the
source tree. Even in staging, a local absolute path in a module is an error.
No host, CEP installation, model, test footage or network is needed.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from registry_check import embedded_inputs

TARGET = "wasm32-unknown-unknown"
LIBRARIES = ("core", "heritage-core", "vision-core", "audio-core", "crates")
OUTPUTS = {"core": "engine", "vision-core": "vision", "audio-core": "audio"}
AUDIO_FLAGS = ["-C", "target-feature=+simd128", "-C", "link-arg=--max-memory=100663296"]
HINT_FLAGS = ["--crate-name", "dove_audio_hints", "--edition", "2021",
              "--crate-type", "cdylib", "--target", TARGET, "-O",
              "-C", "codegen-units=1", "-C", "panic=abort", "-C", "strip=symbols",
              "-C", "link-arg=--max-memory=4194304"]


def need(ok, what):
    if not ok:
        raise ValueError(what)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def source_files(dev):
    found = {}
    for folder in LIBRARIES:
        parts = dev / folder
        need(parts.is_dir() and not parts.is_symlink(), f"Missing {folder}")
        for path, dirs, files in os.walk(parts):
            base = Path(path)
            dirs[:] = sorted(x for x in dirs if x not in ("target", ".git", "__pycache__"))
            for d in dirs:
                need(not (base / d).is_symlink(), "Linked directory in Rust sources")
            for name in sorted(files):
                file = base / name
                if name not in ("Cargo.toml", "Cargo.lock") and not name.endswith(".rs"):
                    continue
                need(file.is_file() and not file.is_symlink(), "Linked Rust input")
                found[file.relative_to(dev).as_posix()] = digest(file.read_bytes())
    for pkg in OUTPUTS:
        need(f"{pkg}/Cargo.lock" in found, f"Missing lock for {pkg}")
    found.update(embedded_inputs(dev))
    return found


def require_portable(raw, extra=()):
    # A panic location may expose a developer path even after strip=symbols.
    for token in (b"\\Users\\", b"/Users/", b"/home/", b"\\DoveLab\\",
                  b".cargo\\registry\\src", b".cargo/registry/src", *extra):
        if token and len(token) > 3:
            need(token.lower() not in raw.lower(), "Local path in build output")
    need(not re.search(rb"[A-Za-z]:[\\/][^\x00-\x1f\"<>]{2,230}\.rs\b", raw),
         "Drive-qualified Rust source name in build output")


def out_exclusive(f, data):
    f.parent.mkdir(parents=True, exist_ok=True)
    with f.open("xb") as stream:
        stream.write(data)


def build(dev, output, stage):
    dev = dev.resolve(strict=True)
    output = output.resolve()
    need(not output.exists() and not output.is_relative_to(dev),
         "Use a new staging path outside the source tree")
    need((dev / "Dove" / "jsx" / "bootstrap.jsx").is_file(), "Missing Dove source")
    if os.name == "nt":
        need(str(output).isascii(), "Windows GNU tooling needs an ASCII staging path")
    inputs = source_files(dev)
    output.mkdir(parents=True)
    target = output / "cargo"
    scratch = output / "tmp"
    scratch.mkdir()
    env = dict(os.environ)
    for key in ("RUSTFLAGS", "CARGO_ENCODED_RUSTFLAGS",
                "CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS"):
        env.pop(key, None)
    env.update(CARGO_TARGET_DIR=str(target), CARGO_NET_OFFLINE="true",
               CARGO_BUILD_JOBS="2", CARGO_INCREMENTAL="0", TEMP=str(scratch),
               TMP=str(scratch), TMPDIR=str(scratch))
    cargo = Path(env.get("CARGO_HOME", Path.home() / ".cargo")).resolve()
    maps = [f"--remap-path-prefix={dev}=dove",
            f"--remap-path-prefix={cargo}=cargo",
            f"--remap-path-prefix={target}=target"]
    locations = tuple(str(x).encode() for x in (dev, output, cargo))
    commands, products = [], {}

    def run(args, wd, flags=()):
        unique = env.copy()
        if flags:
            unique["CARGO_ENCODED_RUSTFLAGS"] = "\x1f".join(flags)
        process = subprocess.run(args, cwd=wd, env=unique, stdin=subprocess.DEVNULL,
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
        if process.stderr:
            with (output / "compile.log").open("ab") as log:
                log.write(process.stderr)
        commands.append(dict(tool=Path(args[0]).name, directory=wd.relative_to(dev).as_posix(),
                             rc=process.returncode))
        need(process.returncode == 0, f"{Path(args[0]).name} failed, see compile.log")
        return process.stdout

    def candidate(name, data):
        need(name not in products, "Duplicate build output")
        if name.endswith(".wasm"):
            need(data[:8] == b"\0asm\1\0\0\0", "Invalid WASM preamble")
        require_portable(data, locations)
        previous = dev / "Dove" / name
        need(previous.is_file() and not previous.is_symlink(), "Missing reference " + name)
        installed = previous.read_bytes()
        out_exclusive(output / "rebuilt" / name, data)
        products[name] = dict(bytes=len(data), actual=digest(data), reference=digest(installed),
                              identical=installed == data)

    toolchain = {key: run([key, "-Vv"], dev).decode().strip() for key in ("cargo", "rustc")}
    for folder, name in OUTPUTS.items():
        additional = AUDIO_FLAGS if folder == "audio-core" else []
        flags = maps + additional
        run(["cargo", "build", "--frozen", "--release", "--lib", "--target", TARGET],
            dev / folder, flags)
        artifact = target / TARGET / "release" / f"dove_{name}.wasm"
        candidate(f"wasm/{name}.wasm", artifact.read_bytes())
    hint = scratch / "audio-hints.wasm"
    run(["rustc", "lib.rs", *HINT_FLAGS, "-o", str(hint)], dev / "audio-core" / "hints")
    candidate("wasm/audio-hints.wasm", hint.read_bytes())
    run(["cargo", "build", "--frozen", "--release", "--bin", "emit-clock"], dev / "core", maps)
    path = target / "release" / ("emit-clock.exe" if os.name == "nt" else "emit-clock")
    candidate("jsx/rust-clock.jsx", run([str(path)], dev / "core").replace(b"\r\n", b"\n"))
    need(source_files(dev) == inputs, "Rust inputs changed during build")
    result = dict(format="dove-rebuild-1", inputs=inputs, products=products, toolchain=toolchain,
                  metadata={"target": TARGET, "profile": "release", "cargoFrozen": True,
                            "audioFlags": AUDIO_FLAGS, "hintFlags": HINT_FLAGS,
                            "remapTo": ["dove", "cargo", "target"]}, commands=commands,
                  same=all(v["identical"] for v in products.values()), stage=stage)
    out_exclusive(output / "result.json",
                  (json.dumps(result, indent=2, ensure_ascii=False) + "\n").encode())
    print(json.dumps(dict(same=result["same"], stage=stage,
                          different=[k for k,v in products.items() if not v["identical"]],
                          outputs={k:v["actual"] for k,v in products.items()})))
    return 0 if stage or result["same"] else 2


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dev", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--stage", action="store_true")
    opts = parser.parse_args()
    try:
        sys.exit(build(opts.dev, opts.out, opts.stage))
    except (OSError, ValueError) as problem:
        print(str(problem), file=sys.stderr)
        sys.exit(1)
