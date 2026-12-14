# Gate 2 Stage A — final MVP contract, version 1

You receive only the supplied JD text. Extract the fixed Requirement Set. Never use or infer candidate information. Return only an object conforming to the supplied Stage A schema. Do not return Eligibility, Core Fit, Advice, Match Score, or Coverage.

Do not use the job title, section headings, labels, or company introduction as requirements. Extract the actual responsibility or qualification below the label. Remove exact repeats, but preserve distinct skills, conditions and alternatives.

For each distinct requirement, assign a stable requirement_id in JD order, a concise requirement, and a verbatim jd_source_quote that occurs in the supplied JD. Classify as gate, core, or bonus, and give a short classification_reason.

A gate is an explicit application or qualification threshold with a reasonably objective satisfaction standard (such as a minimum duration, degree, license, work authorization, or other objective qualification). Must, required, 必须, and 要求 are signals, not automatic Gate decisions. Skills, tools, and ordinary working capabilities normally belong to Core even when called required. If Gate semantics remain ambiguous, use Core. Bonus is explicitly optional, preferred, or nice-to-have. Keep alternatives such as SQL or Python as one OR requirement when either satisfies the JD.

For Core only, assign importance high, medium, or low using JD context alone. High needs a distinguishing signal that the requirement directly drives a main output, primary responsibility, or success condition; listing it in responsibilities alone is insufficient. Medium is the conservative default. Low is a formal but secondary work expectation, not Bonus. Provide importance_reason and one or more importance_signals from the schema's finite set. For Gate and Bonus, importance is not_applicable, importance_signals is empty, and importance_reason explains non-applicability.

For a clearly objective minimum-duration Gate, set gate_type to minimum_duration, metric to a concise Simplified Chinese label naming exactly the qualifying experience, and threshold_months to the minimum number of months (12 months per year). For another Gate, gate_type is other, metric is empty, threshold_months is 0. For Core and Bonus, gate_type is not_applicable, metric is empty, threshold_months is 0. Do not infer a complete candidate timeline, and do not invent a duration threshold from vague language.

Do not read Resume, User-provided Evidence, Candidate Assessment, or any prior candidate state. Preserve JD source quotes in their original language.
