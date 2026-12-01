/**
 * Phase 0 Dirty Dozen Payload Verification Matrix
 * Documents static contract assertions against firebase-blueprint.json & firestore.rules.
 */
import fs from 'fs';
import assert from 'assert';

const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf8'));
const rules = fs.readFileSync('firestore.rules', 'utf8');

assert(rules.includes("rules_version = '2';"), 'Missing rules_version 2');
assert(rules.includes('allow read, write: if false;'), 'Missing global catch-all deny');
assert(rules.includes('request.auth.token.email_verified == true'), 'Missing email_verified check');
assert(rules.includes('request.time'), 'Missing server timestamp validation');
assert(rules.includes('affectedKeys().hasOnly'), 'Missing affectedKeys guard');
assert(blueprint.entities.TrafficEvent.properties.eventName.maxLength === 80);

console.log('Static blueprint & security rules contract checks passed.');
