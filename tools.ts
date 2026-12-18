import { jsonObjectSchema, tool, type JsonObject } from "@future-agi/omega-core";

const scaffoldToolInput = jsonObjectSchema({}, {
  additionalProperties: true,
  description: "Scaffolded tool input. Replace with a stricter schema before production."
});

const toolNames = [
  "clone_target_repo",
  "read_manifest",
  "get_latest_stable",
  "query_osv",
  "test_upgrade",
  "tirion_fix",
  "push_fix_branch",
  "get_sonar_gate",
  "build_report",
  "post_discord"
] as const;

function makeStub(name: string) {
  return tool({
    name,
    description: `Stub for ${name}. Replace with a real implementation before production.`,
    inputSchema: scaffoldToolInput,
    annotations: {
      title: name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
      readOnly: false,
      destructive: false,
      idempotent: true,
      risk: "low",
      approval: { mode: "never", reason: "Generated scaffold tool." },
      evidence: { required: true, kinds: ["argument_keys", "content_preview"], maxPreviewChars: 1200 },
      provenance: { kind: "local", source: "m0lt" }
    },
    async execute(input: JsonObject) {
      return { tool: name, args: input, status: "stubbed" } as JsonObject;
    }
  });
}

export const scaffoldTools = toolNames.map(makeStub);
