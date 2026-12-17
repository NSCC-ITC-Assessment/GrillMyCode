import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readInputs } from '../src/inputs.js';

const ENV_KEYS = [
  'INPUT_GITHUB_TOKEN',
  'INPUT_API_KEY',
  'INPUT_TARGET_REPOSITORY',
  'INPUT_TARGET_REF',
];
const saved = {};

beforeEach(() => {
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  process.env.INPUT_GITHUB_TOKEN = 'token';
  process.env.INPUT_API_KEY = 'key';
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

const REPO = 'my-school/cs-principles-lab-3-jsmith';

const read = (repository, ref) => {
  if (repository !== undefined) process.env.INPUT_TARGET_REPOSITORY = repository;
  if (ref !== undefined) process.env.INPUT_TARGET_REF = ref;
  const { targetRepository, targetRef } = readInputs();
  return { targetRepository, targetRef };
};

describe('target_repository and target_ref inputs', () => {
  it('are empty unless set', () => {
    expect(read()).toEqual({ targetRepository: '', targetRef: '' });
    expect(read(' ', ' ')).toEqual({ targetRepository: '', targetRef: '' });
  });

  it.each(['', 'main', 'feature/login', 'phase1', 'v1.0', 'refs/tags/phase1'])(
    'accept the ref "%s"',
    (ref) => {
      expect(read(` ${REPO} `, ref)).toEqual({ targetRepository: REPO, targetRef: ref });
    },
  );

  it.each([
    'cs-principles-lab-3-jsmith',
    `https://github.com/${REPO}`,
    `my-school/${REPO}`,
    'my-school/',
    'my-school/lab 3',
  ])('reject the repository "%s"', (repository) => {
    expect(() => read(repository)).toThrow('is not a repository name');
  });

  it.each(['main~1', 'main@{1}', 'a..b', '-x', 'my branch', 'phase*', 'main^', 'main:src'])(
    'reject the ref "%s"',
    (ref) => {
      expect(() => read(REPO, ref)).toThrow('is not a branch or tag name');
    },
  );

  it('reject a ref with no repository', () => {
    expect(() => read('', 'phase1')).toThrow('target_repository is not set');
  });
});
