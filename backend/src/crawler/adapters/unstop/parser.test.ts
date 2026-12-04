import test from 'node:test';
import assert from 'node:assert/strict';

import { parseUnstopPayload } from './parser';

test('Unstop parser maps an explicit registration deadline', () => {
  const deadline = '2027-01-31T23:59:00.000Z';

  const parsed = parseUnstopPayload({
    data: [
      {
        id: 101,
        title: 'Unstop Hackathon',
        registration_deadline: deadline,
        updated_at: '2027-02-05T10:00:00.000Z',
      },
    ],
  });

  assert.equal(parsed.length, 1);
  assert.equal(
    parsed[0]?.registrationDeadline?.toISOString(),
    new Date(deadline).toISOString(),
  );
});

test('Unstop parser does not infer a registration deadline from updated_at', () => {
  const updatedAt = '2027-02-05T10:00:00.000Z';

  const parsed = parseUnstopPayload({
    data: [
      {
        id: 102,
        title: 'Unstop Hackathon Without Deadline',
        updated_at: updatedAt,
      },
    ],
  });

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0]?.registrationDeadline, undefined);
  assert.equal(
    (parsed[0]?.rawData as { entry?: { updated_at?: string } } | undefined)
      ?.entry?.updated_at,
    updatedAt,
  );
});
