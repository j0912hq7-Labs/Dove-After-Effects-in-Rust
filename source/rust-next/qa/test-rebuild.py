"""Offline tests for rebuild.py. No compiler or Adobe software is started."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
import json
from registry_check import REGISTRY, validate

spec = importlib.util.spec_from_file_location("dove_rebuild", Path(__file__).with_name("rebuild.py"))
unit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(unit)


class RebuildTests(unittest.TestCase):
    def test_path_check_rejects_actual_platform_prefixes(self):
        for sample in (rb"E:\Source\my project\x\src\overlay.rs", b"/home/user/a.rs",
                       rb"C:\Users\Alice\.cargo\registry\src\abc.rs", b"/Users/test/dev/abc.rs",
                       b"\\DoveLab\\scratch\\temporary", b"/tmp/custom/project/sub"):
            with self.subTest(sample=sample), self.assertRaises(ValueError):
                unit.require_portable(b"\0asm" + sample, [b"/tmp/custom/project"])

    def test_portable_modules_keep_actionable_relative_paths(self):
        unit.require_portable(rb"dove\heritage-core\src\overlay.rs")
        unit.require_portable(rb"cargo\registry\src\serde_json-1.0.157\src\value\index.rs")
        unit.require_portable(b"rustc/abcdef/library/alloc/src/lib.rs")

    def test_staging_is_new_and_outside_development_tree(self):
        with tempfile.TemporaryDirectory() as f:
            tree = Path(f)
            for path in [tree, tree / "build", tree / "Dove" / "bin"]:
                with self.assertRaisesRegex(ValueError, "outside"):
                    unit.build(tree, path, True)
            locked = tree / "existing"
            unit.out_exclusive(locked, b"first")
            with self.assertRaises(FileExistsError):
                unit.out_exclusive(locked, b"second")
            self.assertEqual(locked.read_bytes(), b"first")

    def test_cargo_locks_are_mandatory_and_cache_is_ignored(self):
        with tempfile.TemporaryDirectory() as f:
            tree = Path(f)
            for d in unit.LIBRARIES:
                (tree / d).mkdir()
            with self.assertRaisesRegex(ValueError, "Missing lock"):
                unit.source_files(tree)
            for d in unit.OUTPUTS:
                unit.out_exclusive(tree / d / "Cargo.lock", b"version = 4")
            unit.out_exclusive(tree / "vision-core" / "target" / "dummy.rs", b"not src")
            unit.out_exclusive(tree / "audio-core" / "hints" / "lib.rs", b"public")
            with self.assertRaisesRegex(ValueError, "missing or linked"):
                unit.source_files(tree)
            table = (Path(__file__).resolve().parents[1] / REGISTRY).read_bytes()
            unit.out_exclusive(tree / REGISTRY, table)
            result = unit.source_files(tree)
            self.assertEqual(len(result), 5)
            self.assertEqual(result[REGISTRY], unit.digest(table))
            self.assertEqual(result["audio-core/hints/lib.rs"], unit.digest(b"public"))


    def test_reject_invalid_embedded_data_before_compiling(self):
        table = (Path(__file__).resolve().parents[1] / REGISTRY).read_bytes()
        for mutate in (
            lambda v: v["cards"].append(v["cards"][0]),
            lambda v: v["lists"]["classic"].append("overflow"),
            lambda v: v["lists"]["signal"].pop(),
            lambda v: v["mutex"]["classic"].append(["a", "b"]),
            lambda v: v["mutex"]["signal"].append(v["mutex"]["signal"][0][::-1]),
            lambda v: v["weights"].pop(),
            lambda v: v["weights"].__setitem__(0, True),
            lambda v: v["cards"][0][2][0].__setitem__(1, 1001),
            lambda v: v["cards"][0][2][0].__setitem__(3, -1),
            lambda v: v["cards"][0][2].pop(0),
            lambda v: v["cards"][0][3].append(v["cards"][0][2][0][0]),
        ):
            db = json.loads(table)
            mutate(db)
            with self.subTest(line=mutate.__code__.co_firstlineno), self.assertRaises(ValueError):
                validate(json.dumps(db).encode("utf8"))
        with self.assertRaisesRegex(ValueError, "duplicate"):
            validate(b'{"cards": [], "cards": []}')


if __name__ == "__main__":
    unittest.main()
