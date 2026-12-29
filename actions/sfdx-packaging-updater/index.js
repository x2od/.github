// Adapted from trailheadapps/github-action-sfdx-packaging-updater (CC0-1.0).
// This file uses only Node built-ins, so the action needs no node_modules.
const fs = require('node:fs');

const PROJECT_FILE = 'sfdx-project.json';
const README_FILE = 'README.md';

/**
 * Keeps only the last listed version alias of each package.
 * It changes `project` and returns the README text with the new IDs.
 */
function prunePackageVersions(project, readme) {
	const aliases = project.packageAliases ?? {};

	for (const { package: packageName } of project.packageDirectories) {
		if (!packageName) {
			continue;
		}

		// The Salesforce CLI adds each new version at the end of packageAliases.
		const versionKeys = Object.keys(aliases).filter((key) => key.startsWith(`${packageName}@`));
		const latestKey = versionKeys.pop();

		for (const key of versionKeys) {
			readme = readme.replaceAll(aliases[key], aliases[latestKey]);
			delete aliases[key];
		}
	}

	return readme;
}

function run() {
	const projectText = fs.readFileSync(PROJECT_FILE, 'utf8');
	const project = JSON.parse(projectText);
	const readme = fs.readFileSync(README_FILE, 'utf8');

	const before = JSON.stringify(project);
	const newReadme = prunePackageVersions(project, readme);

	// Write only real changes, so that a run with no new version changes no file.
	if (JSON.stringify(project) !== before) {
		const indent = projectText.match(/^[ \t]+/m)?.[0] ?? 4;
		fs.writeFileSync(PROJECT_FILE, `${JSON.stringify(project, null, indent)}\n`);
	}
	if (newReadme !== readme) {
		fs.writeFileSync(README_FILE, newReadme);
	}

	if (process.env.GITHUB_OUTPUT) {
		fs.appendFileSync(process.env.GITHUB_OUTPUT, 'isSuccess=true\n');
	}
}

try {
	run();
} catch (error) {
	// A workflow command is 1 line, so encode the characters that would cut it.
	const message = error.message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
	console.log(`::error::${message}`);
	process.exitCode = 1;
}
