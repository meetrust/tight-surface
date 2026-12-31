// Run from the repository root. The detectors own their rules and verdicts.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { release } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import index from '../skill/contracts.json' with { type: 'json' };

const protocol = 1;
const matrix = ['chromium', 'webkit', 'firefox'].flatMap(engine =>
  ['native', 'react'].map(adapter => ({ engine, adapter, file: 'logs/' + engine + '-' + adapter + '.json' })));
const details = {
  Surface: {
    scope: '相邻表面。仅 --strict-surface 判严格门禁，普通页面检查只列 findings',
    registry: 'tools/surface/manifest.json', input: 'PAGE [--strict-surface] [页面参数]，自动加 --json',
    args: '"$PAGE" --strict-surface --surface-root main --json',
  },
  Content: {
    scope: 'profile 声明的页面、状态和检查。规则筛选或浏览器替换仅供诊断',
    registry: 'tools/content/rules.json', input: '--profile FILE [--rule ID] [--out FILE] 或 --list-rules',
    args: '--profile "$PROFILE"',
  },
  Control: {
    scope: '已构建的参考适配器及批准计划，覆盖仍为 PARTIAL。自定计划仅供诊断',
    registry: 'tools/control-contract/rules.json', input: '[--plan FILE] [--profile FILE] [--output FILE] [--diagnostic [--only TARGET]]',
    args: '--output "$DIR/control.json"',
  },
  Interaction: {
    scope: 'Interaction / Motion 异步报告，Night 1440×900，Chromium、WebKit、Firefox × Native DOM、React。未覆盖全部 IR、动效或实体设备',
    registry: 'tools/control-contract/reference/interaction-lab/guide/index.html',
    input: 'http://127.0.0.1:PORT/index.html [新日志目录]，先按 interaction-lab/README.md 构建和启动',
    args: 'http://127.0.0.1:4181/index.html',
  },
  README: {
    scope: '仓库首页的本地静态契约，警告不阻断。未验证外链、译意或 GitHub 渲染',
    input: 'README 路径', args: 'README.md',
  },
};

const json = value => JSON.stringify(value, null, 2) + '\n';
const digest = data => ({ bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') });
const git = (...args) => execFileSync('git', ['--no-optional-locks', ...args], { encoding: 'utf8' }).trim();

function describe(name) {
  const spec = index.contracts[name];
  const { args, ...info } = details[name];
  const paths = [index.cli, 'skill/contracts.json', spec.entry, spec.guide.split('#')[0], info.registry, spec.motion?.split('#')[0]].filter(Boolean);
  return { ...spec, ...info, command: 'node ' + index.cli + ' run ' + name + ' "$TASK" "$DIR" ' + args,
    sources: Object.fromEntries(paths.map(path => [path, digest(readFileSync(path))])) };
}

function readme(text) {
  const summary = /: (\d+) errors, (\d+) warnings\n?$/.exec(text);
  if (!summary) throw new Error('Missing README summary. See stderr');
  const diagnostics = [];
  for (const [, level, line, message] of text.matchAll(/^(ERROR|WARN) +(?:line (\d+): )?(.+)$/gm)) {
    diagnostics.push({ level, line: line ? Number(line) : null, message });
  }
  return { mode: 'formal', gate: { passed: Number(summary[1]) === 0, errors: +summary[1], warnings: +summary[2] }, diagnostics };
}

function interaction(read) {
  const runs = matrix.map(({ engine, adapter, file }) => {
    try {
      const log = JSON.parse(read(file));
      if (log.engine !== engine || log.adapter !== adapter || !['PASS', 'FAIL'].includes(log.status)) {
        throw new Error('Unexpected engine, adapter or status');
      }
      return { engine, adapter, file, version: log.version, status: log.status, failure: log.failure };
    } catch (error) {
      return { engine, adapter, file, status: 'INCOMPLETE', reason: error.message };
    }
  });
  return { mode: 'async', runs, gate: { passed: runs.every(run => run.status === 'PASS') } };
}

function interpret(name, args, read) {
  const text = read('stdout');
  if (name === 'README') return readme(text);
  if (name === 'Interaction') return interaction(read);
  if (args.includes('--help') || (name === 'Surface' && args.includes('-h'))) return { mode: 'help' };
  const stdout = JSON.parse(text);
  if (name === 'Surface') {
    if (!args.includes('--strict-surface') && Array.isArray(stdout)) return { mode: 'findings', diagnostics: stdout };
    if (!stdout.scans?.length || !stdout.scans.every(scan => scan.scopes?.length && scan.result?.mode === 'strict')) {
      throw new Error('Missing strict Surface scans');
    }
    const scans = stdout.scans.map(({ width, theme, status, statusReason, gatePassed, scopes }, i) =>
      ({ width, theme, status, statusReason, gatePassed, scopes, raw: 'stdout#/scans/' + i + '/result' }));
    return { mode: 'strict', gate: { passed: stdout.gatePassed, status: stdout.status }, scans, diagnostics: stdout.findings };
  }
  if (name === 'Content' && args.includes('--list-rules')) return { mode: 'discovery', rules: stdout.rules.length };
  const file = name === 'Control' && args.includes('--output') ? 'control.json' : 'stdout';
  const report = file === 'stdout' ? stdout : JSON.parse(read(file));
  const { gate, results } = report;
  if (!isDeepStrictEqual(gate, stdout.gate) || !['formal', 'diagnostic'].includes(gate?.mode) || !Array.isArray(results)) {
    throw new Error('Missing report or inconsistent gate');
  }
  const diagnostics = [];
  results.forEach((row, i) => {
    if (row.status !== 'PASS' || row.exception) diagnostics.push({ raw: file + '#/results/' + i, status: row.status,
      rule: row.rule_id ?? row.identity?.rule, selector: row.selector, reason: row.reason });
  });
  return { mode: gate.mode, file, gate, diagnostics, count: results.length, error: report.error,
    plan: report.plan, profile: name === 'Content' ? report.declaration : report.profile, source: report.source };
}

function verdict({ contract, args, native }, read) {
  let result;
  try {
    result = interpret(contract, args, read);
  } catch (error) {
    result = { mode: 'error', error: error.message };
  }
  const { mode, gate, runs } = result;
  const code = native.exitCode;
  const incomplete = runs?.some(run => run.status === 'INCOMPLETE');
  const failed = result.error || native.error || native.signal || code === 2 || gate?.counts?.ERROR;
  let execution = 'COMPLETED', qualityGate = 'NOT_EVALUATED', exitCode = code;
  if (failed || incomplete) {
    execution = incomplete ? 'INCOMPLETE' : 'ERROR';
    exitCode = 2;
  } else if (['discovery', 'help', 'findings', 'diagnostic'].includes(mode)) {
    qualityGate = mode === 'diagnostic' ? 'DIAGNOSTIC' : 'NOT_EVALUATED';
    exitCode = code || 3;
  } else if (typeof gate?.passed !== 'boolean' || code !== Number(!gate.passed) ||
      (gate.passed && ((result.count != null && !(gate.required > 0 && result.count >= gate.required)) ||
        result.scans?.some(scan => !scan.gatePassed)))) {
    execution = 'ERROR';
    result.error = 'Incomplete evidence or exit code disagrees with gate';
    exitCode = 2;
  } else {
    qualityGate = gate.passed ? 'PASS' : 'FAIL';
  }
  return { execution, qualityGate, exitCode, result };
}

function run(contract, task, dir, args) {
  if (!Object.hasOwn(index.contracts, contract) || !task || !dir) throw new Error('Expected run CONTRACT TASK NEW_DIR [native arguments]');
  const spec = describe(contract);
  const [commit, tree] = git('rev-parse', 'HEAD', 'HEAD^{tree}').split('\n');
  const repository = { name: 'tight-surface', commit, tree, dirty: Boolean(git('status', '--porcelain')) };
  mkdirSync(dir);
  const files = {}, inputs = [];
  function capture(path, file) {
    const data = readFileSync(path);
    if (resolve(path) !== resolve(dir, file)) writeFileSync(join(dir, file), data, { flag: 'wx' });
    files[file] = digest(data);
  }
  if (contract === 'Surface' && !args.includes('--json')) args.push('--json');
  if (contract === 'Interaction') args[1] ??= join(dir, 'logs');
  const freshLogs = contract === 'Interaction' && !existsSync(args[1]);
  const python = spec.entry.endsWith('.py');
  const command = python ? ['python3', contract === 'README' ? '-IB' : '-B'] : [process.execPath];
  command.push(spec.entry, ...args);
  const option = key => args.includes(key) ? args[args.indexOf(key) + 1] : args.find(arg => arg.startsWith(key + '='))?.slice(key.length + 1);
  const paths = python || contract === 'Interaction' ? [args[0]] : [option('--plan'), option('--profile')];
  for (const path of paths.filter(Boolean)) {
    const input = { path };
    if (statSync(path, { throwIfNoEntry: false })?.isFile()) {
      input.file = 'input-' + inputs.length;
      capture(path, input.file);
    }
    inputs.push(input);
  }

  const environment = { platform: process.platform, arch: process.arch, release: release(), node: process.version };
  if (python) environment.python = spawnSync('python3', ['--version'], { encoding: 'utf8' }).stdout?.trim();
  const stdout = openSync(join(dir, 'stdout'), 'wx'), stderr = openSync(join(dir, 'stderr'), 'wx');
  const started = new Date().toISOString();
  const start = performance.now();
  const proc = spawnSync(command[0], command.slice(1), { stdio: ['ignore', stdout, stderr] });
  const elapsedMs = Math.round((performance.now() - start) * 1000) / 1000;
  closeSync(stdout);
  closeSync(stderr);
  const native = { command, started, elapsedMs, exitCode: proc.status, signal: proc.signal, error: proc.error?.message };
  for (const file of ['stdout', 'stderr']) capture(join(dir, file), file);
  const output = option('--output');
  if (contract === 'Control' && files.stdout.bytes && output && existsSync(output)) capture(output, 'control.json');
  if (freshLogs && existsSync(args[1])) {
    if (resolve(args[1]) !== resolve(dir, 'logs')) mkdirSync(join(dir, 'logs'));
    for (const { file } of matrix) {
      for (const name of [file, file.replace('.json', '-failure.png')]) {
        const path = join(args[1], name.slice('logs/'.length));
        if (existsSync(path)) capture(path, name);
      }
    }
  }

  const record = { protocol, task, repository, contract, spec, inputs, args, environment, native, files,
    independentReview: 'PENDING', ownerDecision: null };
  Object.assign(record, verdict(record, reader(dir, files)));
  writeFileSync(join(dir, 'run.json'), json(record), { flag: 'wx' });
  process.exitCode = record.exitCode;
  return record;
}

function reader(dir, files) {
  return file => {
    if (!Object.hasOwn(files, file)) throw new Error('Missing ' + file);
    return readFileSync(join(dir, file), 'utf8');
  };
}

function verify(path) {
  try {
    const record = JSON.parse(readFileSync(path));
    const { protocol: version, files, execution, qualityGate, exitCode, result } = record;
    if (version !== protocol || !files?.stdout || !files.stderr) throw new Error('Unknown protocol or missing streams');
    for (const { file } of record.inputs) {
      if (file && !Object.hasOwn(files, file)) throw new Error('Unbound input: ' + file);
    }
    const dir = realpathSync(dirname(path));
    for (const [file, expected] of Object.entries(files)) {
      const actual = realpathSync(join(dir, file));
      if (!actual.startsWith(dir + sep) || !isDeepStrictEqual(digest(readFileSync(actual)), expected)) {
        throw new Error('Evidence mismatch: ' + file);
      }
    }
    const observed = verdict(record, reader(dir, files));
    if (!isDeepStrictEqual(JSON.parse(json(observed)), { execution, qualityGate, exitCode, result })) {
      throw new Error('Result does not match native evidence');
    }
    return { path, contract: record.contract, verified: true, qualityGate };
  } catch (error) {
    process.exitCode = 2;
    return { path, verified: false, error: error.message };
  }
}

const [action, ...args] = process.argv.slice(2);
try {
  if (action === 'list') {
    const contracts = Object.fromEntries(Object.keys(index.contracts).map(name => [name, describe(name)]));
    process.stdout.write(json({ protocol, ...index, contracts, mode: 'discovery', qualityGate: 'NOT_EVALUATED' }));
  } else if (action === 'run') {
    process.stdout.write(json(run(args[0], args[1], args[2], args.slice(3))));
  } else if (action === 'verify' && args.length) {
    process.stdout.write(json(args.map(verify)));
  } else throw new Error('Use list | run CONTRACT TASK NEW_DIR [native arguments] | verify RUN.json ...');
} catch (error) {
  process.exitCode = 2;
  process.stdout.write(json({ execution: 'ERROR', qualityGate: 'NOT_EVALUATED', error: error.message }));
}
