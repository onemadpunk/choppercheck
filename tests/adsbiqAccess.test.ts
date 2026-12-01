import test from 'node:test';
import { execFileSync } from 'node:child_process';

test('ADSB IQ setup preserves identity, keeps credentials private and honours evaluation cooldown', () => {
  execFileSync(process.platform === 'win32' ? 'python' : 'python3',
    ['-m', 'unittest', 'discover', '-s', 'tests', '-p', 'adsbiq_access_test.py'], { stdio: 'pipe' });
});
