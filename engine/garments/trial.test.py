import concurrent.futures
from pathlib import Path
import sqlite3
import tempfile
import unittest

SCHEMA = Path(__file__).with_name("001-trial.sql").read_text()

class Trial(unittest.TestCase):
    def test_parallel_and_reopen(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "trial.sqlite"
            with sqlite3.connect(path) as db:
                db.executescript(SCHEMA)

            def reserve(key):
                try:
                    with sqlite3.connect(path, timeout=10) as db:
                        db.execute("INSERT INTO garment_trial_calls(user_id,input_digest,stage,started_ms) VALUES(?,?,'product',0)", ("fixture", key))
                    return True
                except sqlite3.IntegrityError:
                    return False

            with concurrent.futures.ThreadPoolExecutor(8) as pool:
                self.assertEqual(sum(pool.map(reserve, ["same"] * 16)), 1)
                self.assertEqual(sum(pool.map(reserve, map(str, range(24)))), 9)
            with sqlite3.connect(path) as db:
                self.assertEqual(db.execute("SELECT count(*) FROM garment_trial_calls").fetchone()[0], 10)
                with self.assertRaises(sqlite3.IntegrityError):
                    db.execute("DELETE FROM garment_trial_calls")
            self.assertFalse(reserve("after-restart"))

if __name__ == "__main__":
    unittest.main()
