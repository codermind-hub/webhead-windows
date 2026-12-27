// Leaves only the installer in release/. The rest is a few hundred megabytes of working files.
import { readdirSync, rmSync } from 'node:fs';
for (const f of readdirSync('release')) if (f !== 'WEBHEAD-Setup.exe') rmSync(`release/${f}`, { recursive: true, force: true });
