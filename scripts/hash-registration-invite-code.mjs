#!/usr/bin/env node
/**
 * Print the SHA-256 hash to configure as REGISTRATION_INVITE_CODE_HASH,
 * enabling invite-code self-registration in the sync relay.
 *
 * Usage: node scripts/hash-registration-invite-code.mjs
 * Reads the invite code from stdin (so it stays out of shell history and
 * process lists) and prints only its hash. The code itself is shared with
 * family members privately; rotate it by changing the env value.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const code = readFileSync(0, 'utf8').trim();
if (!code) {
  console.error(
    'Usage: echo -n "your invite code" | node scripts/hash-registration-invite-code.mjs',
  );
  process.exit(1);
}
console.log(createHash('sha256').update(code, 'utf8').digest('hex'));
