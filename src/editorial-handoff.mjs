// The standalone dashboard embeds this factory so the same validation runs offline.
export function createEditorialHandoff() {
  const statuses = ["approve", "revise", "dismiss"];

  async function sha256(value) {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  }

  function required(value, field, max) {
    if (typeof value !== "string" || !value.trim() || value.length > max) {
      throw new TypeError("Enter " + field + " using 1 to " + max + " characters.");
    }
    return value;
  }

  async function fingerprint(item) {
    const { proposal } = item;
    if (item.decision !== "review" || item.approval?.status !== "pending_human_review" ||
        proposal?.status !== "ready_for_review" || !proposal.sections?.length) {
      throw new TypeError("Only proposals ready for review support an editorial handoff.");
    }
    const page = new URL(proposal.schema?.url);
    if (page.protocol !== "https:" || page.username || page.password) {
      throw new TypeError("The proposal needs an HTTPS target page.");
    }
    const base_revision = required(proposal.revision, "a base revision", 64);
    const draft = [];
    const base = [];
    for (const section of proposal.sections) {
      const heading = required(section.heading, "a section heading", 180);
      const prior = required(section.before_text, "existing copy", 4000);
      const text = required(section.proposed_text, "proposed copy", 4000);
      if (section.status !== "supported_passage" || !section.citations?.some(citation => citation.quote === text)) {
        throw new TypeError("Each proposed section needs its supporting excerpt.");
      }
      draft.push({ heading, text });
      base.push({ heading, text: prior });
    }
    const target_url = page.href;
    const [base_sha256, draft_sha256] = await Promise.all([sha256(base), sha256(draft)]);
    const evidence_sha256 = item.citation_evidence === undefined ? undefined
      : await sha256([item.citation_evidence, proposal.sections.map(section => section.citations)]);
    return { target_url, base_revision, base_sha256, draft_sha256,
      ...(evidence_sha256 !== undefined && { evidence_sha256 }), draft };
  }

  function readDecision({ decision, reviewer, rationale, recorded_at }) {
    if (!statuses.includes(decision)) throw new TypeError("Choose an editorial decision.");
    if (typeof recorded_at !== "string" || !Number.isFinite(Date.parse(recorded_at)) ||
        new Date(recorded_at).toISOString() !== recorded_at) {
      throw new TypeError("The decision needs a valid UTC timestamp.");
    }
    return {
      decision,
      reviewer: required(reviewer, "a reviewer label", 80),
      rationale: required(rationale, "a rationale", 500),
      recorded_at,
    };
  }

  async function record(item, fields) {
    const decision = readDecision({ ...fields, recorded_at: new Date().toISOString() });
    const { draft: _draft, ...binding } = await fingerprint(item);
    return { schema: "serp-delta-editorial-decision/1", ...decision, ...binding };
  }

  async function replay(item, receipt) {
    if (receipt?.schema !== "serp-delta-editorial-decision/1") throw new TypeError("Choose a valid decision receipt.");
    const { draft, ...binding } = await fingerprint(item);
    if (receipt.evidence_sha256 !== binding.evidence_sha256 ||
        Object.entries(binding).some(([key, value]) => receipt[key] !== value)) {
      throw new TypeError("The target, base revision, proposed copy, or bound evidence changed. Record a new decision.");
    }
    const decision = readDecision(receipt);
    if (decision.decision !== "approve") return null;
    return {
      artifact: "local_editorial_preview",
      target_url: binding.target_url,
      base_revision: binding.base_revision,
      draft_sha256: binding.draft_sha256,
      ...(binding.evidence_sha256 !== undefined && { evidence_sha256: binding.evidence_sha256 }),
      title: item.proposal.title,
      sections: draft,
    };
  }

  return { record, replay };
}
