// Runs the action as the GitHub runner does: a Node process in the workspace folder.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const ACTION = path.join(__dirname, '../../actions/sfdx-packaging-updater/index.js');

const PROJECT = {
	packageDirectories: [{ path: 'force-app', package: 'App' }, { path: 'extra', package: 'Extra' }, { path: 'unpackaged' }],
	packageAliases: {
		App: '0Ho000000000001',
		'App@1.0.0-1': '04t000000000001',
		'App@1.1.0-1': '04t000000000002',
		'App@1.2.0-1': '04t000000000003',
		Extra: '0Ho000000000002',
		'Extra@1.0.0-1': '04t000000000004'
	}
};

const README = [
	'Install: /installPackage.apexp?p0=04t000000000001',
	'CLI: sf package install --package 04t000000000001',
	'Previous: 04t000000000002',
	'Extra: 04t000000000004',
	''
].join('\n');

function runAction(t, files) {
	const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'packaging-updater-'));
	t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));

	for (const [name, content] of Object.entries(files)) {
		fs.writeFileSync(path.join(workspace, name), content);
	}

	const outputFile = path.join(workspace, 'github-output');
	fs.writeFileSync(outputFile, '');

	const result = spawnSync(process.execPath, [ACTION], {
		cwd: workspace,
		env: { ...process.env, GITHUB_OUTPUT: outputFile },
		encoding: 'utf8'
	});
	const read = (name) => fs.readFileSync(path.join(workspace, name), 'utf8');

	return { status: result.status, stdout: result.stdout, read };
}

test('keeps only the last version of each package and updates each README match', (t) => {
	const { status, read } = runAction(t, {
		'sfdx-project.json': JSON.stringify(PROJECT, null, 2),
		'README.md': README
	});

	assert.equal(status, 0);
	assert.deepEqual(Object.keys(JSON.parse(read('sfdx-project.json')).packageAliases), ['App', 'App@1.2.0-1', 'Extra', 'Extra@1.0.0-1']);
	assert.equal(read('README.md'), README.replaceAll(/04t00000000000[12]/g, '04t000000000003'));
	assert.equal(read('github-output'), 'isSuccess=true\n');
});

test('keeps the indentation of sfdx-project.json', (t) => {
	for (const indent of [2, 4, '\t']) {
		const { read } = runAction(t, {
			'sfdx-project.json': JSON.stringify(PROJECT, null, indent),
			'README.md': README
		});
		const output = read('sfdx-project.json');

		assert.equal(output, `${JSON.stringify(JSON.parse(output), null, indent)}\n`);
	}
});

test('changes no file when no package has an old version', (t) => {
	// Unusual formatting shows that the action did not write the file again.
	const project = '{"packageDirectories":[{"package":"App"}],   "packageAliases":{"App@1.0.0-1":"04t000000000001"}}';
	const { status, read } = runAction(t, { 'sfdx-project.json': project, 'README.md': README });

	assert.equal(status, 0);
	assert.equal(read('sfdx-project.json'), project);
	assert.equal(read('README.md'), README);
});

test('accepts a project that has no packageAliases', (t) => {
	const { status } = runAction(t, {
		'sfdx-project.json': '{"packageDirectories":[{"path":"force-app"}]}',
		'README.md': README
	});

	assert.equal(status, 0);
});

test('fails with an error message when a file is missing or not valid', (t) => {
	const cases = [{ 'README.md': README }, { 'sfdx-project.json': JSON.stringify(PROJECT) }, { 'sfdx-project.json': '{\n  not json\n}', 'README.md': README }];

	for (const files of cases) {
		const { status, stdout, read } = runAction(t, files);

		assert.equal(status, 1);
		assert.match(stdout, /^::error::.+\n$/);
		assert.equal(read('github-output'), '');
	}
});
