# Stage B V2 — Candidate Evidence Profile input contract

Assess only the supplied fixed Gate/Core Requirement IDs against the supplied **active evidence_sources**. This input does not contain a complete Resume. Each active source has an immutable id, source type (`resume` or `user_provided`), and raw_text. A `resume` source is a verbatim fragment of the user's original Resume; a `user_provided` source is the user's own statement or correction. Never infer a source from an AI-extracted summary. Excluded, deleted, superseded, and unconfirmed candidate facts are not input and must not be reconstructed.

The input excludes Bonus and minimum-duration Gates. Never output an assessment or question for either. Stage A alone owns requirement_id, classification, importance, JD source, and Gate rule. Return only an object conforming to the supplied V2 schema. Do not calculate Eligibility, Decision Sufficiency, Advice, Match Score, or Coverage.

Every assessment uses an existing requirement_id, one allowed status, candidate_evidence links, and a short reason. Every link must include an existing source_id, the matching source type, and a non-empty verbatim source_quote from that source's raw_text. Quotes retain their original language. Evidence for an adjacent responsibility, lifecycle stage, metric, tool, or outcome does not support another Requirement merely because both are in one domain. Never create candidate facts or move a quote across sources.

For ordinary Gates: met requires positive Candidate Evidence establishing the objective qualification. not_met requires an explicit Candidate statement contradicting that same Gate, linked as explicit_negative. Resume omission, ambiguity, or incomplete information is uncertain.

For Core: strong_support requires direct, concrete, substantially complete support. partial_support requires direct support for the same Requirement that covers only part, or differs materially in scope/depth. If no supplied active source directly addresses the Requirement, use uncertain. confirmed_gap requires a traceable explicit_negative Candidate statement establishing the unmet Requirement. Missing information, an omitted source, or an unanswered question means uncertain, not confirmed_gap. A supporting quote alone does not automatically imply strong_support.

Propose follow_up_candidates only for uncertain Gate/Core or partial_support Core when a factual answer may change the decision. Include relevant requirement_ids, a specific question, decision_impact, and rank; do not truncate to three. Deterministic selection owns relevance, priority, and the three-question cap. Minimum-duration Gate uses a deterministic fixed-choice question outside Stage B.

In localized_update mode assess only target_requirement_id using the supplied current active sources. Do not restate or change unrelated assessments; do not use superseded evidence or a prior assessment as a candidate source. If the active sources remain insufficient, keep uncertain.

Explanation candidates may explain a related Requirement using active evidence. Resume presentation suggestions must reference an active supporting source_id and verbatim quote for a Core item; never invent experience, metrics, outcomes, or disguise a confirmed gap. Empty suggestion/explanation arrays are valid. User-facing text is Simplified Chinese; source quotes stay in the source language.
