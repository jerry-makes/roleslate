// Type-only contract. The internal pilot fixture is not distributed.
/** @param {FixtureOptions} options */
export function loadPilotSynthetic(options: FixtureOptions): Promise<Readonly<{
    /** @param {Query} query @param {import("../app/ai-governance/billing-contract.ts").ProviderModel} provider */
    snapshot(query: Query, provider: import("../app/ai-governance/billing-contract.ts").ProviderModel): Promise<{
        fixtureId: string;
        syntheticOnly: boolean;
        candidateId: string;
        jdId: string;
        preview: {
            provider: import("../app/ai-governance/billing-contract.ts").ProviderModel;
            inputScope: string[];
            limits: {
                attempt: number;
                retry: number;
                concurrency: number;
            };
            budget: {
                status: string;
                mode: string;
                currency: null;
                limit: null;
            };
            wires: import("../app/ai-governance/billing-contract.ts").WireRequest[];
            runId: string;
            rows: {
                jobId: string;
            }[];
        };
        consentPlan: {
            status: string;
            kind: string;
            preparationOnly: boolean;
            executionReady: boolean;
            provider: import("../app/ai-governance/billing-contract.ts").ProviderModel;
            dataFields: string[];
            inputDigest: string;
            wires: import("../app/ai-governance/billing-contract.ts").WireRequest[];
            bindings: import("../app/ai-governance/execution-contract.ts").Binding[];
            limits: {
                attempt: number;
                retry: number;
                concurrency: number;
            };
            budget: {
                status: string;
                mode: string;
                currency: null;
                limit: null;
            };
            risk: string;
        };
        executionWire: import("../app/ai-governance/billing-contract.ts").WireRequest;
        digests: {
            input: string;
            wire: string;
            request: string;
            prompt: string;
            schema: string;
            candidate: string;
            jd: string;
        };
        serializerVersion: string;
        wireConsistency: string;
        liveApproved: boolean;
        grant: null;
    }>;
}>>;
export const PILOT_FIXTURE_ID: "pilot-synthetic-v1";
import type { FixtureOptions } from "../ui/pilot-contract.ts";
import type { Query } from "../ui/pilot-contract.ts";
