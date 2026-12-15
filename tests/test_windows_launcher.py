"""Verify the Windows launcher stops only Sabadchin listeners."""
import os
from pathlib import Path
import socket
import subprocess
import sys
import time
import unittest


@unittest.skipUnless(os.name == 'nt', 'Windows launcher only')
class WindowsLauncherTests(unittest.TestCase):
    def test_cleanup_releases_sabadchin_ports_and_preserves_unrelated_listener(self):
        root = Path(__file__).resolve().parents[1]
        script = root / 'release' / 'stop-desktop-servers.ps1'
        processes = []

        def start(module, port):
            args = [sys.executable, '-m', module]
            if module == 'cartoptimizer':
                args += ['--port', str(port), '--no-browser']
            else:
                args += [str(port), '--bind', '127.0.0.1']
            process = subprocess.Popen(args, cwd=root, stdout=subprocess.DEVNULL,
                                       stderr=subprocess.DEVNULL)
            processes.append(process)
            deadline = time.monotonic() + 15
            while time.monotonic() < deadline:
                self.assertIsNone(process.poll(), 'Server exited before opening port')
                try:
                    with socket.create_connection(('127.0.0.1', port), timeout=.2):
                        return process
                except OSError:
                    time.sleep(.1)
            self.fail(f'Server did not open port {port}')

        def cleanup(ports, launch_port):
            values = ','.join(str(p) for p in ports)
            command = "& '" + str(script).replace("'", "''") + f"' -Ports @({values}) -LaunchPort {launch_port}"
            return subprocess.run(['powershell.exe', '-NoProfile', '-NonInteractive',
                                   '-ExecutionPolicy', 'Bypass', '-Command', command],
                                  capture_output=True, text=True, timeout=60)

        try:
            # Reserve three distinct dynamic ports so parallel CI jobs do not
            # depend on availability of the user's normal ports.
            with socket.socket() as a, socket.socket() as b, socket.socket() as c:
                for sock in (a, b, c):
                    sock.bind(('127.0.0.1', 0))
                first, second, unrelated = (sock.getsockname()[1] for sock in (a, b, c))
            old_a = start('cartoptimizer', first)
            old_b = start('cartoptimizer', second)
            other = start('http.server', unrelated)
            result = cleanup([first, second, unrelated], first)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            old_a.wait(timeout=5)
            old_b.wait(timeout=5)
            self.assertIsNone(other.poll())
            # Repeated cleanup is harmless and does not kill a foreign app.
            result = cleanup([first, second, unrelated], first)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            blocked = cleanup([unrelated], unrelated)
            self.assertNotEqual(blocked.returncode, 0)
            self.assertIn('still occupied', blocked.stdout)
            self.assertIsNone(other.poll())
        finally:
            for process in processes:
                if process.poll() is None:
                    process.terminate()
                process.wait(timeout=5)


if __name__ == '__main__':
    unittest.main()
