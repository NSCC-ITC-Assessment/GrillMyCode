/**
 * The parts of GitHub and OpenRouter a run talks to, on a local server.
 *
 * What a run writes is kept, so a second run against the same server sees the
 * first one's issue, release and instructor repository. Every request is
 * recorded with the repository it was for and the token it carried, which is
 * what the tests are about. A request no route answers gets a 501 and is
 * listed in `unexpected`.
 */

import { createServer } from 'node:http';
import { Buffer } from 'node:buffer';
import { URL } from 'node:url';

/** One usable question about the file the student's commit adds (see harness.js). */
const AI_REPLY = {
  questions: [
    {
      snippets: [{ file: 'src/score.js', start_line: 1, end_line: 3 }],
      question: 'What does `total` return when it is called with an empty array?',
      answer: 'It returns zero, the starting value given to reduce',
      distractors: ['It returns undefined', 'It throws a TypeError', 'It returns an empty array'],
      broader: false,
    },
  ],
};

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  if (!String(req.headers['content-type']).includes('json')) return body.toString();
  return body.length > 0 ? JSON.parse(body.toString()) : null;
}

/**
 * @param {object} options
 * @param {string[]} options.repositories - `owner/name` of each that exists.
 * @param {string[]} options.collaborators - Direct collaborators on all of them.
 */
export async function startFakeGitHub({ repositories, collaborators }) {
  const repos = new Map();
  // A test changes `archived`, `hiddenFrom` and `readOnlyFor`, the last two
  // lists of tokens, to say who can do what with a repository.
  const addRepo = (slug) =>
    repos.set(slug, {
      issues: [],
      release: null,
      assets: [],
      files: new Map(),
      topics: [],
      archived: false,
      hiddenFrom: [],
      readOnlyFor: [],
    });
  repositories.forEach(addRepo);

  /** @type {{ method: string, path: string, repo: string, token: string, body: any }[]} */
  let requests = [];
  const unexpected = [];
  let origin = '';
  let nextId = 1;

  /** @returns {[status: number, body: any] | undefined} */
  function repoRoute(method, name, rest, body, query, token) {
    // GitHub ignores the letter case of a name, and gives its own back.
    const slug = [...repos.keys()].find((key) => key.toLowerCase() === name.toLowerCase());
    const repo = repos.get(slug);
    if (!slug || !repo || repo.hiddenFrom.includes(token)) return [404, { message: 'Not Found' }];
    const route = `${method} ${rest}`;

    if (route === 'GET ') {
      return [
        200,
        {
          full_name: slug,
          default_branch: 'main',
          description: 'Lab 3',
          archived: repo.archived,
          permissions: { push: !repo.readOnlyFor.includes(token) },
        },
      ];
    }
    if (route === 'PATCH ') return [200, {}];
    if (route === 'GET /languages') return [200, { JavaScript: 100 }];
    if (route === 'GET /collaborators') return [200, collaborators.map((login) => ({ login }))];
    if (route === 'GET /topics') return [200, { names: repo.topics }];
    if (route === 'PUT /topics') return [200, { names: (repo.topics = body.names) }];
    if (method === 'GET' && rest.startsWith('/commits/')) {
      return [200, { author: { login: collaborators[0] }, committer: null }];
    }

    if (route === 'GET /issues') return [200, repo.issues];
    if (route === 'POST /issues') {
      const number = repo.issues.length + 1;
      const issue = {
        ...body,
        number,
        node_id: `${slug}#${number}`,
        html_url: `https://github.com/${slug}/issues/${number}`,
      };
      repo.issues.push(issue);
      return [201, issue];
    }
    if (method === 'POST' && /^\/issues\/\d+\/comments$/.test(rest)) return [201, {}];

    if (route === 'GET /releases/tags/gmc-assessments') {
      return repo.release ? [200, repo.release] : [404, { message: 'Not Found' }];
    }
    if (route === 'POST /releases') {
      repo.release = { id: 1, upload_url: `${origin}/repos/${slug}/upload{?name,label}` };
      return [201, repo.release];
    }
    if (route === 'GET /releases/1/assets') return [200, repo.assets];
    if (method === 'DELETE' && rest.startsWith('/releases/assets/')) {
      const id = Number(rest.split('/').at(-1));
      repo.assets = repo.assets.filter((asset) => asset.id !== id);
      return [204, null];
    }
    if (route === 'POST /upload') {
      const name = query.get('name');
      const asset = {
        id: nextId++,
        name,
        browser_download_url: `https://github.com/${slug}/releases/download/gmc-assessments/${name}`,
      };
      repo.assets.push(asset);
      return [201, asset];
    }

    if (rest.startsWith('/contents/')) {
      const path = decodeURIComponent(rest.slice('/contents/'.length));
      if (method === 'PUT') {
        repo.files.set(path, Buffer.from(body.content, 'base64').toString());
        return [200, {}];
      }
      if (method === 'GET') {
        if (!repo.files.has(path)) return [404, { message: 'Not Found' }];
        const content = Buffer.from(repo.files.get(path)).toString('base64');
        return [200, { sha: `sha-${path}`, encoding: 'base64', content }];
      }
    }
    if (method === 'GET' && rest.startsWith('/git/ref/')) return [200, {}];
    return undefined;
  }

  function graphql({ query, variables }) {
    if (query.includes('pinIssue')) return { pinIssue: { issue: { title: '' } } };
    if (query.includes('updateIssue')) {
      const [slug, number] = variables.issueId.split('#');
      const issue = repos.get(slug).issues[Number(number) - 1];
      Object.assign(issue, { title: variables.title, body: variables.body });
      return { updateIssue: { issue: { number: issue.number, url: issue.html_url } } };
    }
    return undefined;
  }

  function route(method, url, body, token) {
    const inRepo = url.pathname.match(/^\/repos\/([^/]+\/[^/]+)(.*)$/);
    if (inRepo) return repoRoute(method, inRepo[1], inRepo[2], body, url.searchParams, token);
    if (method === 'POST' && url.pathname === '/graphql') {
      const data = graphql(body);
      return data && [200, { data }];
    }
    const inOrg = url.pathname.match(/^\/orgs\/([^/]+)\/repos$/);
    if (method === 'POST' && inOrg) {
      addRepo(`${inOrg[1]}/${body.name}`);
      return [201, { default_branch: 'main' }];
    }
    if (method === 'POST' && url.pathname.startsWith('/openrouter/')) {
      const message = { content: JSON.stringify(AI_REPLY) };
      return [200, { choices: [{ message, finish_reason: 'stop' }] }];
    }
    return undefined;
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, origin);
    const body = await readBody(req);
    const token = String(req.headers.authorization).replace(/^(token|bearer) /i, '');
    requests.push({
      method: req.method,
      path: url.pathname,
      // A GraphQL call names an issue, not a repository; node_id holds both.
      repo:
        url.pathname.match(/^\/repos\/([^/]+\/[^/]+)/)?.[1] ??
        body?.variables?.issueId?.split('#')[0] ??
        '',
      token,
      body,
    });
    const answer = route(req.method, url, body, token);
    if (!answer) unexpected.push(`${req.method} ${url.pathname}`);
    const [status, reply] = answer ?? [501, { message: 'No such route in fake-github.js' }];
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(status === 204 ? undefined : JSON.stringify(reply));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  origin = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`;

  return {
    origin,
    unexpected,
    repo: (slug) => repos.get(slug),
    /** The requests since the last call. */
    takeRequests() {
      const taken = requests;
      requests = [];
      return taken;
    },
    stop: () => new Promise((resolve) => server.close(resolve)),
  };
}
