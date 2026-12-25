// Java-Vorgaben aus der Versionsdatei von Minecraft (arguments.jvm).
// minecraft-launcher-core wertet sie nicht aus. Hier werden sie gelesen, mit den Argumenten des
// Launchers und des Nutzers abgeglichen und vor dem Start mit dem gewählten Java geprüft.

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';

const CLASSPATH_OPTIONS = new Set(['-cp', '-classpath', '--class-path']);
// Diese Optionen dürfen ihren Wert als eigenes, folgendes Argument bekommen
const OPTIONS_WITH_VALUE = new Set([
  ...CLASSPATH_OPTIONS, '-p', '--module-path', '--upgrade-module-path', '--add-exports', '--add-opens', '--add-reads',
  '--add-modules', '--limit-modules', '--patch-module', '--enable-native-access'
]);
// Java kennt für dieselbe Einstellung zwei Schreibweisen
const ALIASES = { ThreadStackSize: '-Xss', MaxHeapSize: '-Xmx', InitialHeapSize: '-Xms' };
const GC_RE = /^-XX:\+Use(?:Serial|Parallel|ParallelOld|ConcMarkSweep|G1|Z|Shenandoah|Epsilon)GC$/;
// Entpack-Ordner der Bibliotheken: Sie dürfen in jedem beschreibbaren Ordner liegen
const SCRATCH_PROPERTIES = new Set(['-Djna.tmpdir', '-Dorg.lwjgl.system.SharedLibraryExtractPath', '-Dio.netty.native.workdir']);
const PLACEHOLDER_RE = /\$\{([^}]*)\}/g;

export function currentPlatform() {
  const names = { win32: 'windows', darwin: 'osx' };
  return { name: names[process.platform] || 'linux', arch: process.arch, version: os.release() };
}

function normalizeArch(arch) {
  const value = String(arch || '').toLowerCase();
  if (['ia32', 'x86', 'i386', 'i686'].includes(value)) return 'x86';
  if (['x64', 'x86_64', 'amd64'].includes(value)) return 'x64';
  if (['arm64', 'aarch64'].includes(value)) return 'arm64';
  return value;
}

function compareNumbers(a, b) {
  const left = String(a).split('.').map(part => parseInt(part, 10) || 0);
  const right = String(b).split('.').map(part => parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return diff;
  }
  return 0;
}

function osMatches(condition, platform) {
  return Object.entries(condition).every(([key, wanted]) => {
    if (key === 'name') return wanted === platform.name;
    if (key === 'arch') return normalizeArch(wanted) === normalizeArch(platform.arch);
    if (key === 'version') {
      try { return new RegExp(wanted).test(platform.version); } catch { return false; }
    }
    if (key === 'versionRange') {
      if (wanted?.min && compareNumbers(platform.version, wanted.min) < 0) return false;
      return !(wanted?.max && compareNumbers(platform.version, wanted.max) >= 0);
    }
    return false; // Unbekannte Bedingung: lieber nicht anwenden
  });
}

// Wie bei Mojang: ohne Regeln erlaubt, sonst entscheidet die letzte zutreffende Regel
export function rulesAllow(rules, platform, features = {}) {
  if (!Array.isArray(rules) || rules.length === 0) return true;
  let allowed = false;
  for (const rule of rules) {
    if (rule?.os && !osMatches(rule.os, platform)) continue;
    if (rule?.features && !Object.entries(rule.features).every(([key, wanted]) => Boolean(features[key]) === wanted)) continue;
    allowed = rule?.action === 'allow';
  }
  return allowed;
}

// Fasst zusammen, was zusammengehört: ['--add-exports', 'X'] bleibt ein Eintrag
function groupTokens(tokens) {
  const groups = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token.startsWith('-')) continue; // Wert ohne Option, Java hielte ihn für die Startklasse
    if (!OPTIONS_WITH_VALUE.has(token)) groups.push([token]);
    else if (i + 1 < tokens.length && !tokens[i + 1].startsWith('-')) groups.push([token, tokens[++i]]);
  }
  return groups;
}

// Woran man dieselbe Einstellung erkennt. Modul-Optionen (--add-exports …) sammeln sich an,
// deshalb zählt dort der ganze Eintrag.
function settingKey(group) {
  const arg = group.join('=');
  const flag = arg.match(/^-XX:[+-]?([^=]+)/);
  if (flag) return ALIASES[flag[1]] || `-XX:${flag[1]}`;
  const property = arg.match(/^-D([^=]+)/);
  if (property) return `-D${property[1]}`;
  const size = arg.match(/^-X(?:ss|mx|ms|mn)(?=\d)/);
  return size ? size[0] : arg;
}

// Was minecraft-launcher-core je System selbst setzt (Handler.getJVM)
function libraryArgs(platform, versionId) {
  if (platform.name === 'windows') return ['-XX:HeapDumpPath=MojangTricksIntelDriversForPerformance_javaw.exe_minecraft.exe.heapdump'];
  if (platform.name === 'linux') return ['-Xss1M'];
  return parseInt(String(versionId).split('.')[1], 10) > 12 ? ['-XstartOnFirstThread'] : [];
}

/**
 * Ermittelt die Java-Vorgaben von Minecraft, ohne etwas zu starten oder zu schreiben.
 * values füllt Platzhalter (z. B. launcher_name). natives_directory gilt nur für SCRATCH_PROPERTIES.
 * Ergebnis: groups (Einträge samt zugehörigem Wert), directories (nötige Ordner), skipped (ausgelassen).
 */
export function resolveVersionJvmArgs(versionJson, { platform = currentPlatform(), features = {}, values = {}, userArgs = [] } = {}) {
  const result = { groups: [], directories: [], skipped: [] };
  const entries = versionJson?.arguments?.jvm;
  if (!Array.isArray(entries)) return result;

  const tokens = entries.flatMap(entry => {
    if (typeof entry === 'string') return [entry];
    if (!entry || typeof entry !== 'object' || !rulesAllow(entry.rules, platform, features)) return [];
    return (Array.isArray(entry.value) ? entry.value : [entry.value]).filter(value => typeof value === 'string');
  });

  const userGroups = groupTokens(userArgs);
  const userKeys = new Set(userGroups.map(settingKey));
  const userHasGc = userGroups.some(([arg]) => GC_RE.test(arg));
  const seen = new Set(libraryArgs(platform, versionJson.id));

  for (const group of groupTokens(tokens)) {
    const text = group.join(' ');
    const skip = reason => result.skipped.push({ arg: text, reason });
    const key = settingKey(group);

    if (CLASSPATH_OPTIONS.has(group[0]) || key === '-Djava.library.path') { skip('setzt der Launcher selbst'); continue; }
    if (key === '-Xmx' || key === '-Xms') { skip('Arbeitsspeicher kommt aus den Einstellungen'); continue; }

    const directories = [];
    let unknown = false;
    const filled = group.map(token => token.replace(PLACEHOLDER_RE, (whole, name, offset) => {
      const value = Object.hasOwn(values, name) ? values[name] : '';
      const rest = token.slice(offset + whole.length);
      if (!value || (name === 'natives_directory' && !SCRATCH_PROPERTIES.has(key))) { unknown = true; return whole; }
      if (name === 'natives_directory') directories.push(value + rest);
      return value;
    }));
    if (unknown) { skip('Platzhalter ohne sicheren Wert'); continue; }

    if (userKeys.has(key) || (userHasGc && GC_RE.test(group[0]))) { skip('eigenes Argument hat Vorrang'); continue; }
    const identity = filled.join('=');
    if (seen.has(identity)) { skip('schon gesetzt'); continue; }
    seen.add(identity);

    result.groups.push(filled);
    result.directories.push(...directories);
  }
  return result;
}

// javaw zeigt bei einem Fehler ein Fenster und wartet. Geprüft wird deshalb mit java aus demselben Ordner.
function consoleJava(javaPath) {
  const name = path.basename(javaPath);
  if (!/^javaw(\.exe)?$/i.test(name)) return javaPath;
  const dirs = path.dirname(javaPath) !== '.' ? [path.dirname(javaPath)] : String(process.env.PATH || '').split(path.delimiter);
  const dir = dirs.map(entry => entry.replace(/^"|"$/g, '')).find(entry => entry && fs.existsSync(path.join(entry, 'javaw.exe')));
  const java = dir && path.join(dir, 'java.exe');
  return java && fs.existsSync(java) ? java : null;
}

// 'ok' | 'rejected' (Java lehnt ab) | 'unknown' (Prüfung nicht möglich)
function probeJava(java, args) {
  return new Promise(resolve => {
    execFile(java, [...args, '-version'], { timeout: 10000, windowsHide: true }, err => {
      if (!err) resolve('ok');
      else resolve(typeof err.code === 'number' && !err.killed ? 'rejected' : 'unknown');
    });
  });
}

// Nur Schalter, die sich mit den Vorgaben beißen können. Agenten, Aufzeichnungen und alles,
// was Dateien schreibt, gehört nicht in einen Probelauf.
function probeableUserArgs(userArgs) {
  return userArgs.filter(arg => /^-Xss/.test(arg)
    || (/^-XX:/.test(arg) && !/FlightRecord|OnError|OnOutOfMemory|File|Path|Dump|Archive|AOT|Print|PreTouch/i.test(arg)));
}

// Behält nur Vorgaben, mit denen das gewählte Java wirklich startet
export async function keepSupportedGroups(javaPath, groups, userArgs = []) {
  if (groups.length === 0) return { groups, rejected: [] };
  const java = consoleJava(javaPath || 'java');
  if (!java) return { groups: [], rejected: groups };

  let user = probeableUserArgs(userArgs);
  const first = await probeJava(java, [...groups.flat(), ...user]);
  if (first === 'ok') return { groups, rejected: [] };
  if (first === 'unknown') return { groups: [], rejected: groups };

  // Sind schon die eigenen Argumente fehlerhaft, sagen sie nichts über die Vorgaben aus
  if (user.length && await probeJava(java, user) !== 'ok') user = [];
  const kept = [];
  const rejected = [];
  for (const group of groups) {
    const ok = await probeJava(java, [...kept.flat(), ...group, ...user]) === 'ok';
    (ok ? kept : rejected).push(group);
  }
  return { groups: kept, rejected };
}

/**
 * Liefert die fertige Liste für customArgs: zuerst Minecrafts Vorgaben, danach die eigenen Argumente.
 * Geht etwas schief, bleiben nur die eigenen Argumente übrig, also das Verhalten ohne Vorgaben.
 */
export async function buildCustomJvmArgs({ versionJson, javaPath, userArgs = [], values = {}, log = () => {} }) {
  try {
    const resolved = resolveVersionJvmArgs(versionJson, { values, userArgs });
    for (const dir of resolved.directories) fs.mkdirSync(dir, { recursive: true });
    const { groups, rejected } = await keepSupportedGroups(javaPath, resolved.groups, userArgs);

    if (groups.length) log(`[Launcher] Java-Vorgaben von Minecraft: ${groups.flat().join(' ')}`);
    const overridden = resolved.skipped.filter(entry => entry.reason === 'eigenes Argument hat Vorrang');
    if (overridden.length) log(`[Launcher] Durch eigene Java-Argumente ersetzt: ${overridden.map(entry => entry.arg).join(' ')}`);
    if (rejected.length) log(`[Warnung] Java-Vorgaben ausgelassen, weil dieses Java sie nicht annimmt oder nicht geprüft werden konnte: ${rejected.flat().join(' ')}`);
    return [...groups.flat(), ...userArgs];
  } catch (err) {
    log(`[Warnung] Java-Vorgaben von Minecraft konnten nicht übernommen werden: ${err.message}`);
    return [...userArgs];
  }
}
