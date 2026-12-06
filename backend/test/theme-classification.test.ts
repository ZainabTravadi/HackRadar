import assert from 'node:assert/strict';
import { classifyThemes } from '../src/pipeline/normalizer';

const cases: Array<{ input: string; expected: string[]; description: string }> = [
  {
    input: 'Blockchain hackathon',
    expected: ['web3'],
    description: 'blockchain must not match AI',
  },
  {
    input: 'Retail hackathon',
    expected: ['open'],
    description: 'AI must not match inside retail',
  },
  {
    input: 'AI hackathon',
    expected: ['ai'],
    description: 'standalone AI matches',
  },
  {
    input: 'Build an AI-powered assistant',
    expected: ['ai'],
    description: 'AI followed by punctuation matches',
  },
  {
    input: 'ARTIFICIAL INTELLIGENCE challenge',
    expected: ['ai'],
    description: 'multiword AI phrase matches',
  },
  {
    input: 'Machine Learning and LLM innovation',
    expected: ['ai', 'education'],
    description: 'existing AI phrases and education overlap are preserved',
  },
  {
    input: 'ML hackathon',
    expected: ['ai'],
    description: 'standalone ML matches',
  },
  {
    input: 'HTML development challenge',
    expected: ['open'],
    description: 'ML or AI must not match inside longer words',
  },
  {
    input: 'Build_ai challenge',
    expected: ['open'],
    description: 'AI adjacent to an underscore is not a standalone keyword',
  },
  {
    input: 'βAI hackathon',
    expected: ['open'],
    description: 'AI adjacent to a Unicode letter is not a standalone keyword',
  },
  {
    input: 'AI\u0301 hackathon',
    expected: ['open'],
    description: 'AI adjacent to a Unicode combining mark is not standalone',
  },
  {
    input: 'Build an API for developers',
    expected: ['devtools'],
    description: 'standalone API matches',
  },
  {
    input: 'An API-powered developer tools challenge',
    expected: ['devtools'],
    description: 'short keyword punctuation is supported',
  },
  {
    input: 'Smart Contract Innovation',
    expected: ['web3'],
    description: 'multiword Web3 keyword matches',
  },
  {
    input: 'A ROBOTICS challenge',
    expected: ['robotics'],
    description: 'mixed-case longer keyword matches',
  },
  {
    input: 'Climate-focused innovation',
    expected: ['climate'],
    description: 'longer keyword substring behavior is preserved',
  },
  {
    input: 'A general community innovation event',
    expected: ['social', 'opensource'],
    description: 'community must not match unity inside it',
  },
  {
    input: 'Build a Unity game for the community',
    expected: ['social', 'gaming', 'opensource'],
    description: 'standalone Unity still classifies as gaming',
  },
  {
    input: 'Student robots and games',
    expected: ['gaming', 'robotics', 'education'],
    description: 'plural forms of longer keywords still match',
  },
  {
    input: 'A completely unrelated event',
    expected: ['open'],
    description: 'unmatched text retains open fallback',
  },
];

for (const testCase of cases) {
  assert.deepEqual(
    classifyThemes(testCase.input),
    testCase.expected,
    testCase.description,
  );
}

console.log('Theme classification tests passed.');
