/**
 * Guardian targets come from intent arguments. Only a structural hint may
 * leave the Brain; raw targets and intent args are never forwarded.
 *
 * @param {string | undefined} target
 * @param {string} tool
 * @returns {string}
 */
export function redactTarget(target, tool) {
  const prefix = `${tool}:`;
  return target?.startsWith(prefix) ? `${prefix}[redacted]` : "[redacted]";
}
