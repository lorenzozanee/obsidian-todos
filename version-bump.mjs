import { readFileSync, writeFileSync } from "fs";

const targetVersion = process.env.npm_package_version;
if (!targetVersion) {
	throw new Error("npm_package_version is not set; run this through `npm version`.");
}

const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
const { minAppVersion } = manifest;
manifest.version = targetVersion;
writeFileSync("manifest.json", JSON.stringify(manifest, null, "\t") + "\n");

const versions = JSON.parse(readFileSync("versions.json", "utf8"));
// Always record the released version, even when its minAppVersion was already used by an
// earlier release. The directory reads versions.json to resolve the minimum app version per
// plugin release, so a skipped entry leaves the new release unmapped.
versions[targetVersion] = minAppVersion;
const sorted = Object.fromEntries(
	Object.entries(versions).sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))
);
writeFileSync("versions.json", JSON.stringify(sorted, null, "\t") + "\n");
