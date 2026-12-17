/**
 * Loaded into the action's process ahead of src/main.js by harness.js.
 *
 * Octokit already goes to the harness's server, through GITHUB_API_URL. This
 * sends the calls made with the global fetch there too (the languages API,
 * the PDF upload and OpenRouter), and refuses any other address, so a run can
 * never reach the network. It also stands in for md-to-pdf, which needs a
 * browser that the machine running the tests may not have.
 */

import { registerHooks } from 'node:module';
import { URL } from 'node:url';

const server = process.env.GMC_TEST_SERVER;
const realFetch = globalThis.fetch;

globalThis.fetch = (input, init) => {
  const url = new URL(String(input));
  if (url.origin === server) return realFetch(url, init);
  if (url.origin === 'https://api.github.com') {
    return realFetch(`${server}${url.pathname}${url.search}`, init);
  }
  if (url.origin === 'https://openrouter.ai') {
    return realFetch(`${server}/openrouter${url.pathname}`, init);
  }
  throw new Error(`The test run tried to reach ${url.href}`);
};

const FAKE_PDF = `data:text/javascript,${encodeURIComponent(
  `export const mdToPdf = async () => ({ content: Buffer.from('%PDF-fake') });`,
)}`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'md-to-pdf') return { url: FAKE_PDF, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
