import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";

const upstream = "pingdotgg/t3code";
const nightlyPattern = /^v\d+\.\d+\.\d+-nightly\.\d{8}\.[1-9]\d*$/;
const git = (...args) => NodeChildProcess.execFileSync("git", args, { encoding: "utf8" }).trim();

try {
  if (git("branch", "--show-current") !== "slk" || git("status", "--porcelain") !== "") {
    throw new Error("Check out slk with a clean working tree before syncing.");
  }

  const tags = NodeChildProcess.execFileSync(
    "gh",
    [
      "api",
      `repos/${upstream}/releases?per_page=100`,
      "--jq",
      ".[] | select(.prerelease and (.draft | not)) | .tag_name",
    ],
    { encoding: "utf8" },
  );
  const publishedTags = tags.split(/\r?\n/).filter((entry) => nightlyPattern.test(entry));
  const requestedTag = process.env.SLK_UPSTREAM_TAG?.trim();
  if (requestedTag && !publishedTags.includes(requestedTag)) {
    throw new Error("The requested upstream tag is not a published nightly.");
  }
  const tag = requestedTag || publishedTags[0];
  if (!tag) throw new Error("No published upstream nightly found.");

  git("fetch", "--no-tags", `https://github.com/${upstream}.git`, `refs/tags/${tag}`);
  const upstreamCommit = git("rev-parse", "FETCH_HEAD^{commit}");
  try {
    NodeChildProcess.execFileSync(
      "git",
      ["merge", "--no-ff", "-m", `Merge upstream ${tag}`, upstreamCommit],
      {
        stdio: "inherit",
      },
    );
  } catch {
    if (NodeFS.existsSync(git("rev-parse", "--git-path", "MERGE_HEAD"))) git("merge", "--abort");
    throw new Error(
      `Merge failed for ${tag} at ${upstreamCommit}. Resolve it on slk before releasing.`,
    );
  }

  console.log(`Integrated ${tag} (${upstreamCommit}) into slk.`);
  if (process.env.GITHUB_OUTPUT) {
    NodeFS.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `tag=${tag}\nupstream_commit=${upstreamCommit}\n`,
    );
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
