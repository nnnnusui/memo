import { execFileSync } from "node:child_process";

import { labels, labelsOf, type Commit } from "./pullRequestLabels.ts";

/** Of `gh api`, whose `{owner}` and `{repo}` are those of the repository it runs in. */
const ask = <Answer>(...args: string[]): Answer => JSON.parse(execFileSync("gh", ["api", ...args], { encoding: "utf8" })) as Answer;

const askPages = <Item>(path: string): Item[] => ask<Item[][]>("--paginate", "--slurp", path).flat();

const commitsOf = (number: string): Commit[] =>
  askPages<{ sha: string; commit: { message: string }; parents: unknown[] }>(`repos/{owner}/{repo}/pulls/${number}/commits?per_page=100`)
    .filter(({ parents }) => parents.length === 1)
    .map(({ sha, commit }) => {
      const { files } = ask<{ files: { filename: string; previous_filename?: string }[] }>(`repos/{owner}/{repo}/commits/${sha}`);
      return {
        message: commit.message,
        files: files.flatMap(({ filename, previous_filename: previous }) => (previous === undefined ? [filename] : [previous, filename])),
      };
    });

type Linked = { data: { repository: { pullRequest: { closingIssuesReferences: { nodes: { labels: { nodes: { name: string }[] } }[] } } } } };

const labelsOfIssues = (number: string): string[] => {
  const query = `query($owner: String!, $repo: String!, $number: Int!) {
    repository(owner: $owner, name: $repo) {
      pullRequest(number: $number) { closingIssuesReferences(first: 50) { nodes { labels(first: 50) { nodes { name } } } } }
    }
  }`;
  const { data } = ask<Linked>("graphql", "-F", "owner={owner}", "-F", "repo={repo}", "-F", `number=${number}`, "-f", `query=${query}`);
  return data.repository.pullRequest.closingIssuesReferences.nodes.flatMap((issue) => issue.labels.nodes.map(({ name }) => name));
};

/**
 * Labels a pull request by its commits and the issues that it closes. Of the labels it has, only those told by commits
 * are taken off once they no longer hold.
 * @example
 *   // node develop/labelPullRequest.ts 10
 *   // node develop/labelPullRequest.ts 10 --dry-run
 */
const main = (number: string | undefined, dryRun: boolean): void => {
  if (number === undefined || !/^\d+$/.test(number)) throw new Error("The number of a pull request is missing");
  const path = `repos/{owner}/{repo}/issues/${number}/labels`;
  const wanted = new Set<string>([...labelsOf(commitsOf(number)), ...labelsOfIssues(number)]);
  const held = askPages<{ name: string }>(path).map(({ name }) => name);
  const added = [...wanted].filter((name) => !held.includes(name));
  const removed = Object.values<string>(labels).filter((name) => held.includes(name) && !wanted.has(name));
  console.log(`#${number}`, { added, removed });
  if (dryRun) return;
  if (added.length > 0) ask("--method", "POST", path, ...added.flatMap((name) => ["-f", `labels[]=${name}`]));
  for (const name of removed) ask("--method", "DELETE", `${path}/${encodeURIComponent(name)}`);
};

main(process.argv[2], process.argv.includes("--dry-run"));
