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

type Linked = { data: { repository: { pullRequest: { closingIssuesReferences: { nodes: { number: number }[] } } } } };

const issuesClosedBy = (number: string): string[] => {
  const query = `query($owner: String!, $repo: String!, $number: Int!) {
    repository(owner: $owner, name: $repo) {
      pullRequest(number: $number) { closingIssuesReferences(first: 50) { nodes { number } } }
    }
  }`;
  const { data } = ask<Linked>("graphql", "-F", "owner={owner}", "-F", "repo={repo}", "-F", `number=${number}`, "-f", `query=${query}`);
  return data.repository.pullRequest.closingIssuesReferences.nodes.map((issue) => String(issue.number));
};

/** A pull request counts as an issue here. Changes the labels of `number` to `change` of them, and answers those. */
const relabel = (number: string, change: (held: readonly string[]) => readonly string[], dryRun: boolean): readonly string[] => {
  const path = `repos/{owner}/{repo}/issues/${number}/labels`;
  const held = askPages<{ name: string }>(path).map(({ name }) => name);
  const wanted = change(held);
  const added = wanted.filter((name) => !held.includes(name));
  const removed = held.filter((name) => !wanted.includes(name));
  console.log(`#${number}`, { added, removed });
  if (dryRun) return wanted;
  if (added.length > 0) ask("--method", "POST", path, ...added.flatMap((name) => ["-f", `labels[]=${name}`]));
  for (const name of removed) ask("--method", "DELETE", `${path}/${encodeURIComponent(name)}`);
  return wanted;
};

/**
 * Labels a pull request by its commits, taking off those that no longer hold and keeping those of other kinds. The
 * issues that it closes are given all of its labels, and lose none.
 * @example
 *   // node develop/labelPullRequest.ts 10
 *   // node develop/labelPullRequest.ts 10 --dry-run
 */
const main = (number: string | undefined, dryRun: boolean): void => {
  if (number === undefined || !/^\d+$/.test(number)) throw new Error("The number of a pull request is missing");
  const ofCommits: readonly string[] = labelsOf(commitsOf(number));
  const isOther = (name: string) => !Object.values<string>(labels).includes(name);
  const given = relabel(number, (held) => [...held.filter(isOther), ...ofCommits], dryRun);
  for (const issue of issuesClosedBy(number)) relabel(issue, (held) => [...new Set([...held, ...given])], dryRun);
};

main(process.argv[2], process.argv.includes("--dry-run"));
