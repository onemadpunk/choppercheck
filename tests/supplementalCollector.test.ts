import test from 'node:test';
import { execFileSync } from 'node:child_process';

test('Pi collector preserves source timestamps, missing values, units and restart budget', () => {
  execFileSync(process.platform === 'win32' ? 'python' : 'python3',
    ['-m', 'unittest', 'discover', '-s', 'tests', '-p', 'supplemental_collector_test.py'], { stdio: 'pipe' });
});
