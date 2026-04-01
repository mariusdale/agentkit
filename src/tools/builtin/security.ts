import { resolve } from "node:path";

import { PermissionError } from "../../core/errors";

function normalizeRoots(roots?: string[]): string[] {
  return (roots && roots.length > 0 ? roots : [process.cwd()]).map((root) => resolve(root));
}

export function assertPathAllowed(path: string, roots?: string[]): string {
  const resolvedPath = resolve(path);
  const allowedRoots = normalizeRoots(roots);
  const permitted = allowedRoots.some((root) => {
    if (resolvedPath === root) {
      return true;
    }

    const prefix = root.endsWith("/") ? root : `${root}/`;
    return resolvedPath.startsWith(prefix);
  });

  if (!permitted) {
    throw new PermissionError(
      `Path "${resolvedPath}" is outside the allowed roots: ${allowedRoots.join(", ")}.`,
    );
  }

  return resolvedPath;
}

export function extractCommandName(command: string): string {
  const trimmed = command.trim();
  const match = trimmed.match(/^([^\s]+)/u);
  return match?.[1] ?? "";
}

export function assertCommandAllowed(
  command: string,
  allowedCommands?: string[],
  blockedCommands?: string[],
): string {
  const executable = extractCommandName(command);
  if (!executable) {
    throw new PermissionError("Shell command must include an executable.");
  }

  const normalizedExecutable = executable.toLowerCase();
  const blocked = (blockedCommands ?? []).map((item) => item.toLowerCase());
  if (blocked.includes(normalizedExecutable)) {
    throw new PermissionError(`Shell command "${executable}" is blocked by policy.`);
  }

  if (allowedCommands && allowedCommands.length > 0) {
    const allowed = allowedCommands.map((item) => item.toLowerCase());
    if (!allowed.includes(normalizedExecutable)) {
      throw new PermissionError(`Shell command "${executable}" is not in the allowlist.`);
    }
  }

  return executable;
}

function isPrivateIpv4(hostname: string): boolean {
  if (/^10\./u.test(hostname)) {
    return true;
  }
  if (/^127\./u.test(hostname)) {
    return true;
  }
  if (/^192\.168\./u.test(hostname)) {
    return true;
  }
  const match = hostname.match(/^172\.(\d{1,3})\./u);
  if (!match) {
    return false;
  }
  const secondOctet = Number(match[1]);
  return secondOctet >= 16 && secondOctet <= 31;
}

function isPrivateHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === "localhost" ||
    normalized === "::1" ||
    normalized.endsWith(".local") ||
    isPrivateIpv4(normalized)
  );
}

export function assertUrlAllowed(
  rawUrl: string,
  options: {
    allowedHosts?: string[];
    blockedHosts?: string[];
    allowHttp?: boolean;
    allowPrivateHosts?: boolean;
  } = {},
): URL {
  const url = new URL(rawUrl);
  const normalizedHost = url.hostname.toLowerCase();
  const blockedHosts = (options.blockedHosts ?? []).map((host) => host.toLowerCase());
  const allowedHosts = options.allowedHosts?.map((host) => host.toLowerCase());

  if (blockedHosts.includes(normalizedHost)) {
    throw new PermissionError(`Host "${normalizedHost}" is blocked by policy.`);
  }

  if (allowedHosts && !allowedHosts.includes(normalizedHost)) {
    throw new PermissionError(`Host "${normalizedHost}" is not in the allowlist.`);
  }

  if (url.protocol !== "https:" && !(options.allowHttp && url.protocol === "http:")) {
    throw new PermissionError(
      `Protocol "${url.protocol}" is not allowed. Enable allowHttp to permit plain HTTP.`,
    );
  }

  if (!options.allowPrivateHosts && isPrivateHost(normalizedHost) && normalizedHost !== "localhost") {
    throw new PermissionError(`Private host "${normalizedHost}" is blocked by policy.`);
  }

  return url;
}
