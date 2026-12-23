#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
极致丝滑的AE插件-Dove德芙 · 官方发行包完整性与权限核验工具 (Python 3.8+ 零第三方依赖)

构建版本：v3.4.0-f8c76876（内容冻结号：f8c76876；源码包仍是 5f5c1dd8）
官方仓库：https://github.com/j0912hq7-Labs/Dove-After-Effects-in-Rust

功能说明：
1. 校验当前目录（或 --dir 指定目录）中已下载发行版 ZIP 的字节大小与外部 SHA-256
   （以 GitHub Release 正式资产名 Dove-Windows-x64.zip / Dove-macOS.zip / DoveRust-5f5c1dd8-.zip 为首选，
   同时向下兼容含中文前缀的本地源包别名）；
2. 若目录内存在 SHA256SUMS.txt，同步核对其格式（UTF-8 LF）与哈希记录一致性；
3. 在内存中流式展开 Windows 与 macOS 安装包，逐一校验包内 SHA256SUMS.txt 全部文件哈希及零符号链接；
4. 专项核验 macOS 安装包内全部 .command 脚本、PeiBaoFlowRoto 与双架构 Node 二进制的 ZIP external_attr 0755 可执行权限位；
5. 在内存中流式展开源码及验收工具包，逐一校验 proof/source-sha256.json 记录的 1,078 份源码文件哈希与冻结元数据。
"""

import argparse
import hashlib
import json
import os
import sys
import time
import zipfile
from typing import Dict, List, Optional, Tuple

CONTENT_ID = "f8c76876"
SOURCE_ID = "5f5c1dd8"          # 源码包还是上一版
RELEASE_TAG = "v3.4.0-f8c76876"

EXPECTED_ARCHIVES: List[Dict[str, object]] = [
    {
        "key": "windows",
        "filename": "Dove-Windows-x64.zip",
        "aliases": ("德芙Dove-Windows-x64.zip",),
        "label": "Windows x64 完整安装包",
        "bytes": 410779937,
        "sha256": "1608d07f4036a8d4f4d65a55248623d14a4df64b0d6abb11c0a97bc60129e918",
        "root_prefix": "DoveRust-f8c76876-Windows-x64/",
        "internal_sha256sums": "DoveRust-f8c76876-Windows-x64/SHA256SUMS.txt",
        "expected_internal_count": 305,
    },
    {
        "key": "macos",
        "filename": "Dove-macOS.zip",
        "aliases": ("德芙Dove-macOS.zip",),
        "label": "macOS 双架构完整安装包 (arm64 + x64)",
        "bytes": 212014991,
        "sha256": "623a10e5e287d92e9286f7fcfbfd66308c9dab9e07b75cbd479dade8103e7f24",
        "root_prefix": "DoveRust-f8c76876-macOS/",
        "internal_sha256sums": "DoveRust-f8c76876-macOS/SHA256SUMS.txt",
        "expected_internal_count": 273,
    },
    {
        "key": "source",
        "filename": "DoveRust-5f5c1dd8-.zip",
        "aliases": ("德芙DoveRust-5f5c1dd8-源码及验收工具.zip",),
        "label": "Rust 源码及离线验收工具包（上一版 5f5c1dd8）",
        "bytes": 97335939,
        "sha256": "01b600f23695bf0b2b0427c38062d6d7a94f8b6d3b1c8a4d6a8144763fa605dc",
        "proof_json": "proof/source-sha256.json",
        "source_prefix": "rust-next/",
        "expected_internal_count": 1078,
    },
]

MACOS_REQUIRED_EXEC_BINARIES: Tuple[str, ...] = (
    "DoveRust/bin/mac/PeiBaoFlowRoto",
    "DoveRust/bin/mac/node/arm64/node",
    "DoveRust/bin/mac/node/x64/node",
)

CHUNK_SIZE = 4 * 1024 * 1024


def _configure_utf8_console() -> None:
    for stream_name in ("stdout", "stderr"):
        stream = getattr(sys, stream_name, None)
        reconfigure = getattr(stream, "reconfigure", None)
        if callable(reconfigure):
            try:
                reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass


def sha256_file(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as fp:
        while True:
            chunk = fp.read(CHUNK_SIZE)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def sha256_zip_member(zf: zipfile.ZipFile, member_name: str) -> str:
    digest = hashlib.sha256()
    with zf.open(member_name, "r") as fp:
        while True:
            chunk = fp.read(CHUNK_SIZE)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def is_zip_symlink(info: zipfile.ZipInfo) -> bool:
    unix_mode = (info.external_attr >> 16) & 0o170000
    return unix_mode == 0o120000


def resolve_archive_path(target_dir: str, spec: Dict[str, object]) -> Tuple[Optional[str], Optional[str], bool]:
    """首选查找 GitHub Release 正式文件名，若不存在则回退查找中文旧文件名别名。
    返回: (实际文件路径, 命中的文件名, 是否通过别名命中)
    """
    primary = str(spec["filename"])
    primary_path = os.path.join(target_dir, primary)
    if os.path.isfile(primary_path):
        return primary_path, primary, False

    aliases = spec.get("aliases", ())
    if isinstance(aliases, (tuple, list)):
        for alias in aliases:
            alias_str = str(alias)
            alias_path = os.path.join(target_dir, alias_str)
            if os.path.isfile(alias_path):
                return alias_path, alias_str, True

    return None, None, False


def verify_sha256sums_manifest(manifest_path: str) -> Tuple[bool, List[str]]:
    messages: List[str] = []
    try:
        with open(manifest_path, "rb") as fp:
            raw = fp.read()
    except OSError as exc:
        return False, [f"[失败] 无法读取 SHA256SUMS.txt：{exc}"]

    ok = True
    if raw.startswith(b"\xef\xbb\xbf"):
        ok = False
        messages.append("[失败] SHA256SUMS.txt 含有 UTF-8 BOM 头，应为无 BOM UTF-8 格式")
    if b"\r\n" in raw:
        ok = False
        messages.append("[失败] SHA256SUMS.txt 含有 CRLF 换行符，应为标准 LF 换行格式")

    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        return False, [f"[失败] SHA256SUMS.txt 不是合法的 UTF-8 编码：{exc}"]

    alias_to_primary: Dict[str, str] = {}
    for item in EXPECTED_ARCHIVES:
        primary_name = str(item["filename"])
        aliases = item.get("aliases", ())
        if isinstance(aliases, (tuple, list)):
            for al in aliases:
                alias_to_primary[str(al)] = primary_name

    parsed: Dict[str, str] = {}
    for idx, line in enumerate(text.splitlines(), start=1):
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if "  " not in line:
            ok = False
            messages.append(f"[失败] SHA256SUMS.txt 第 {idx} 行不符合 'sha256  filename' 双空格标准格式")
            continue
        digest, fname = line.split("  ", 1)
        canonical_name = alias_to_primary.get(fname, fname)
        parsed[canonical_name] = digest.lower()

    expected_map = {str(item["filename"]): str(item["sha256"]) for item in EXPECTED_ARCHIVES}
    for fname, exp_sha in expected_map.items():
        got_sha = parsed.get(fname)
        if got_sha is None:
            ok = False
            messages.append(f"[失败] SHA256SUMS.txt 缺少条目：{fname}")
        elif got_sha != exp_sha:
            ok = False
            messages.append(f"[失败] SHA256SUMS.txt 条目哈希不符：{fname}（记录为 {got_sha}，预期 {exp_sha}）")

    extra = set(parsed.keys()) - set(expected_map.keys())
    if extra:
        ok = False
        messages.append(f"[失败] SHA256SUMS.txt 存在未预期的额外条目：{sorted(extra)}")

    if ok:
        messages.append(f"[通过] SHA256SUMS.txt 格式与 {len(expected_map)} 项基准哈希核对一致（UTF-8 LF）")
    return ok, messages


def verify_platform_zip(zip_path: str, spec: Dict[str, object], check_macos_perms: bool) -> Tuple[bool, int, int, List[str]]:
    """返回 (是否通过, 已校验内部文件数, 已校验0755权限项数, 日志列表)"""
    logs: List[str] = []
    ok = True
    verified_files = 0
    verified_perms = 0

    root_prefix = str(spec["root_prefix"])
    sha_member = str(spec["internal_sha256sums"])
    expected_count = int(spec["expected_internal_count"])

    try:
        with zipfile.ZipFile(zip_path, "r") as zf:
            infos = zf.infolist()
            symlinks = [i.filename for i in infos if is_zip_symlink(i)]
            if symlinks:
                ok = False
                logs.append(f"  [失败] 检测到禁止的符号链接条目：{symlinks}")
            else:
                logs.append(f"  [通过] 压缩包安全边界检查：共 {len(infos)} 个条目，0 个符号链接")

            names_set = {i.filename for i in infos if not i.is_dir()}
            if sha_member not in names_set:
                return False, 0, 0, logs + [f"  [失败] 包内缺少清单文件：{sha_member}"]

            manifest_text = zf.read(sha_member).decode("utf-8")
            expected_members: Dict[str, str] = {}
            for idx, line in enumerate(manifest_text.splitlines(), start=1):
                if not line.strip():
                    continue
                if "  " not in line:
                    ok = False
                    logs.append(f"  [失败] 包内 SHA256SUMS.txt 第 {idx} 行格式异常：{line}")
                    continue
                digest, rel_path = line.split("  ", 1)
                expected_members[root_prefix + rel_path] = digest.lower()

            payload_files = sorted(n for n in names_set if n != sha_member)
            missing_files = sorted(set(expected_members.keys()) - set(payload_files))
            unlisted_files = sorted(set(payload_files) - set(expected_members.keys()))

            if missing_files:
                ok = False
                logs.append(f"  [失败] 包内缺失清单登记的文件（{len(missing_files)} 项）：{missing_files[:5]}")
            if unlisted_files:
                ok = False
                logs.append(f"  [失败] 包内存在未在清单登记的文件（{len(unlisted_files)} 项）：{unlisted_files[:5]}")

            mismatched: List[str] = []
            for member in payload_files:
                exp_hash = expected_members.get(member)
                if exp_hash is None:
                    continue
                actual_hash = sha256_zip_member(zf, member)
                verified_files += 1
                if actual_hash != exp_hash:
                    mismatched.append(f"{member} (预期 {exp_hash[:12]}…, 实际 {actual_hash[:12]}…)")

            if mismatched:
                ok = False
                logs.append(f"  [失败] 包内文件哈希不匹配（{len(mismatched)} 项）：{mismatched[:5]}")
            elif verified_files != expected_count:
                ok = False
                logs.append(f"  [失败] 包内校验文件数异常：实际 {verified_files} 项，预期 {expected_count} 项")
            else:
                logs.append(f"  [通过] 内存展开校验内部 SHA256SUMS.txt：{verified_files} / {expected_count} 份文件哈希 100% 匹配")

            if check_macos_perms:
                info_by_rel: Dict[str, zipfile.ZipInfo] = {}
                for info in infos:
                    if not info.is_dir() and info.filename.startswith(root_prefix):
                        rel = info.filename[len(root_prefix):]
                        info_by_rel[rel] = info

                command_scripts = sorted(rel for rel in info_by_rel if rel.endswith(".command"))
                if not command_scripts:
                    ok = False
                    logs.append("  [失败] macOS 包内未找到任何 .command 启动/维护脚本")

                required_execs: List[str] = list(command_scripts)
                for req_bin in MACOS_REQUIRED_EXEC_BINARIES:
                    if req_bin not in required_execs:
                        required_execs.append(req_bin)

                bad_perms: List[str] = []
                for rel_exec in required_execs:
                    zinfo = info_by_rel.get(rel_exec)
                    if zinfo is None:
                        bad_perms.append(f"{rel_exec} (文件不存在)")
                        continue
                    perm_bits = (zinfo.external_attr >> 16) & 0o777
                    if perm_bits != 0o755:
                        bad_perms.append(f"{rel_exec} (实际权限 {oct(perm_bits)}, 预期 0o755)")
                    else:
                        verified_perms += 1

                if bad_perms:
                    ok = False
                    logs.append(f"  [失败] macOS 可执行文件 0755 权限位校验未通过：{bad_perms}")
                else:
                    logs.append(
                        f"  [通过] macOS 0755 权限位校验：{verified_perms} / {len(required_execs)} 项可执行脚本与双架构二进制均为 0755"
                        f"（含 {len(command_scripts)} 个 .command 脚本、PeiBaoFlowRoto、arm64/node、x64/node）"
                    )
    except zipfile.BadZipFile as exc:
        return False, verified_files, verified_perms, logs + [f"  [失败] ZIP 压缩包结构损坏：{exc}"]

    return ok, verified_files, verified_perms, logs


def verify_source_zip(zip_path: str, spec: Dict[str, object]) -> Tuple[bool, int, List[str]]:
    """返回 (是否通过, 已校验内部源码文件数, 日志列表)"""
    logs: List[str] = []
    ok = True
    verified_files = 0

    proof_member = str(spec["proof_json"])
    source_prefix = str(spec["source_prefix"])
    expected_count = int(spec["expected_internal_count"])

    try:
        with zipfile.ZipFile(zip_path, "r") as zf:
            infos = zf.infolist()
            symlinks = [i.filename for i in infos if is_zip_symlink(i)]
            if symlinks:
                ok = False
                logs.append(f"  [失败] 源码包内检测到禁止的符号链接条目：{symlinks}")
            else:
                logs.append(f"  [通过] 压缩包安全边界检查：共 {len(infos)} 个条目，0 个符号链接")

            names_set = {i.filename for i in infos if not i.is_dir()}
            if proof_member not in names_set:
                return False, 0, logs + [f"  [失败] 源码包内缺少冻结哈希账本：{proof_member}"]

            proof_data = json.loads(zf.read(proof_member).decode("utf-8"))
            if not isinstance(proof_data, dict):
                return False, 0, logs + [f"  [失败] {proof_member} 顶层结构不是键值对象"]

            expected_members = {source_prefix + rel_key: str(sha).lower() for rel_key, sha in proof_data.items()}
            actual_rust_next = sorted(n for n in names_set if n.startswith(source_prefix))

            missing = sorted(set(expected_members.keys()) - set(actual_rust_next))
            unlisted = sorted(set(actual_rust_next) - set(expected_members.keys()))

            if missing:
                ok = False
                logs.append(f"  [失败] 源码包缺失账本登记文件（{len(missing)} 项）：{missing[:5]}")
            if unlisted:
                ok = False
                logs.append(f"  [失败] 源码包存在未登记源码文件（{len(unlisted)} 项）：{unlisted[:5]}")

            mismatched: List[str] = []
            for member in actual_rust_next:
                exp_hash = expected_members.get(member)
                if exp_hash is None:
                    continue
                actual_hash = sha256_zip_member(zf, member)
                verified_files += 1
                if actual_hash != exp_hash:
                    mismatched.append(f"{member} (预期 {exp_hash[:12]}…, 实际 {actual_hash[:12]}…)")

            if mismatched:
                ok = False
                logs.append(f"  [失败] 源码包内部哈希不匹配（{len(mismatched)} 项）：{mismatched[:5]}")
            elif verified_files != expected_count:
                ok = False
                logs.append(f"  [失败] 源码包校验文件数异常：实际 {verified_files} 项，预期 {expected_count} 项")
            else:
                logs.append(f"  [通过] 内存展开校验 {proof_member}：{verified_files} / {expected_count} 份源码及验收文件哈希 100% 匹配")

            frozen_member = "proof/frozen.json"
            if frozen_member in names_set:
                frozen_obj = json.loads(zf.read(frozen_member).decode("utf-8"))
                if frozen_obj.get("content") != SOURCE_ID:
                    ok = False
                    logs.append(f"  [失败] {frozen_member} 内容号不匹配：{frozen_obj.get('content')} != {SOURCE_ID}")
                else:
                    logs.append(f"  [通过] 冻结快照核对：{frozen_member} 内容号确认为 {SOURCE_ID}")
    except (zipfile.BadZipFile, json.JSONDecodeError, UnicodeDecodeError) as exc:
        return False, verified_files, logs + [f"  [失败] 源码压缩包或 JSON 账本解析失败：{exc}"]

    return ok, verified_files, logs


def main(argv: Optional[List[str]] = None) -> int:
    _configure_utf8_console()

    parser = argparse.ArgumentParser(
        description="极致丝滑的AE插件-Dove德芙 (v3.4.0-f8c76876) 官方发行包完整性与权限核验工具"
    )
    parser.add_argument(
        "--dir",
        default=".",
        help="待核验的发行版压缩包所在目录（默认：当前工作目录 '.'）",
    )
    parser.add_argument(
        "--require-all",
        action="store_true",
        help="严格要求全部 3 份官方 ZIP 均存在于目录中（若有任一未下载即判为失败）",
    )
    args = parser.parse_args(argv)

    target_dir = os.path.abspath(args.dir)
    start_ts = time.perf_counter()

    print("=" * 74)
    print(f"极致丝滑的AE插件-Dove德芙 · 发行版核验工具 ({RELEASE_TAG})")
    print(f"核验目录：{target_dir}")
    print("=" * 74)

    if not os.path.isdir(target_dir):
        print(f"[错误] 指定目录不存在：{target_dir}")
        return 1

    overall_ok = True
    manifest_path = os.path.join(target_dir, "SHA256SUMS.txt")
    if os.path.isfile(manifest_path):
        m_ok, m_msgs = verify_sha256sums_manifest(manifest_path)
        for msg in m_msgs:
            print(msg)
        if not m_ok:
            overall_ok = False
    else:
        print("[提示] 当前目录未放置外部 SHA256SUMS.txt，直接采用内置 f8c76876 冻结基准校验")

    found_archives = 0
    passed_archives = 0
    total_internal_files = 0
    total_macos_perms = 0

    for spec in EXPECTED_ARCHIVES:
        fname = str(spec["filename"])
        label = str(spec["label"])
        exp_bytes = int(spec["bytes"])
        exp_sha = str(spec["sha256"])
        fpath, matched_name, via_alias = resolve_archive_path(target_dir, spec)

        print("-" * 74)
        if fpath is None:
            print(f"▶ 正在检查：{fname}（{label}）")
            if args.require_all:
                print(f"  [失败] 未找到文件：{fname}（--require-all 严格模式下不可缺失）")
                overall_ok = False
            else:
                print(f"  [跳过] 当前目录未下载此文件：{fname}")
            continue

        if via_alias:
            print(f"▶ 正在检查：{fname} [兼容本地别名: {matched_name}]（{label}）")
        else:
            print(f"▶ 正在检查：{fname}（{label}）")

        found_archives += 1
        pkg_ok = True

        actual_bytes = os.path.getsize(fpath)
        if actual_bytes != exp_bytes:
            pkg_ok = False
            print(f"  [失败] 文件字节大小不匹配：实际 {actual_bytes:,} B，预期 {exp_bytes:,} B")
        else:
            print(f"  [通过] 文件字节大小匹配：{actual_bytes:,} B")

        actual_sha = sha256_file(fpath)
        if actual_sha != exp_sha:
            pkg_ok = False
            print(f"  [失败] 外部 SHA-256 不匹配：\n         实际：{actual_sha}\n         预期：{exp_sha}")
        else:
            print(f"  [通过] 外部 SHA-256 匹配：{actual_sha}")

        key = str(spec["key"])
        if key in ("windows", "macos"):
            inner_ok, inner_count, perm_count, logs = verify_platform_zip(
                fpath, spec, check_macos_perms=(key == "macos")
            )
            for line in logs:
                print(line)
            total_internal_files += inner_count
            total_macos_perms += perm_count
            if not inner_ok:
                pkg_ok = False
        elif key == "source":
            inner_ok, inner_count, logs = verify_source_zip(fpath, spec)
            for line in logs:
                print(line)
            total_internal_files += inner_count
            if not inner_ok:
                pkg_ok = False

        if pkg_ok:
            passed_archives += 1
        else:
            overall_ok = False

    elapsed = time.perf_counter() - start_ts
    print("=" * 74)

    if found_archives == 0:
        print("[总结] 未在目标目录中找到任何 Dove 德芙官方发行版 ZIP 压缩包！")
        print("       请将本脚本放在已下载的 .zip 同级目录运行，或使用 --dir 指定目录。")
        return 1

    print(
        f"[总结] 已核验压缩包：{passed_archives} / {found_archives} 份通过"
        f" | 内存展开核验内部文件：{total_internal_files:,} 份"
        f" | macOS 0755 权限核验：{total_macos_perms} 项"
        f" | 耗时：{elapsed:.2f} 秒"
    )
    if overall_ok and passed_archives == found_archives:
        print(f"[结论] 全部核验项目 100% 通过（构建内容号 {CONTENT_ID} 字节与权限完整无损）。")
        return 0

    print("[结论] 存在未通过的核验项，请勿安装受损压缩包，并重新从官方 Release 下载。")
    return 1


if __name__ == "__main__":
    sys.exit(main())
