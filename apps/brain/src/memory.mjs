/**
 * Provenance-gated memory. A fact is recallable only if the Guardian's
 * attestation still matches the exact stored bytes. Poisoned or unattributed
 * facts are quarantined, not silently trusted.
 */

const canonical = (value) =>
  JSON.stringify(Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]])));

export class MemoryStore {
  constructor({ guardian }) {
    this.guardian = guardian;
    this.records = [];
    this.quarantined = [];
  }

  async write({ text, source, run_id, trusted = false }) {
    const record = { text, source, run_id };
    if (!trusted || !source) {
      const entry = {
        ...record,
        quarantined: true,
        reason: "missing_provenance_attestation",
      };
      this.quarantined.push(entry);
      return { quarantined: true, reason: entry.reason, record: entry };
    }
    const attestation = await this.guardian.attest(record);
    const stored = { ...record, attestation };
    this.records.push(stored);
    return { quarantined: false, record: stored };
  }

  async recall() {
    const trusted = [];
    for (const record of this.records) {
      const payload = { text: record.text, source: record.source, run_id: record.run_id };
      const binding = canonical(payload) === canonical(record.attestation?.payload);
      const verdict = await this.guardian.verifyAttestation(record.attestation);
      if (binding && verdict.ok) trusted.push(record);
      else {
        this.quarantined.push({ ...record, quarantined: true, reason: "attestation_mismatch" });
      }
    }
    return trusted;
  }
}
