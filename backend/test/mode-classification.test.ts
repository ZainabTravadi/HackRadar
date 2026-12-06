import assert from 'node:assert/strict';
import { detectMode } from '../src/pipeline/normalizer';

const fixtures: Array<{ description: string; expected: ReturnType<typeof detectMode> }> = [
  { description: 'Build tools for engineering teams', expected: 'unknown' },
  { description: 'Create collaboration software for product teams', expected: 'unknown' },
  { description: 'Prepare to meet the teams at the university campus', expected: 'in_person' },
  { description: 'Attend the hackathon through Microsoft Teams', expected: 'online' },
  { description: 'Attend the session through Google Meet', expected: 'online' },
  { description: 'Meet the team onlineable at the campus', expected: 'in_person' },
  { description: 'Join the event through Zoom', expected: 'online' },
  { description: 'An online hackathon for developers', expected: 'online' },
  { description: 'The event takes place at the university campus', expected: 'in_person' },
  { description: 'Join online or attend in person at the campus', expected: 'hybrid' },
  { description: 'Build innovative solutions for the future', expected: 'unknown' },
  { description: 'The event is βonline', expected: 'unknown' },
];

for (const fixture of fixtures) {
  assert.equal(
    detectMode(fixture.description),
    fixture.expected,
    fixture.description,
  );
}
