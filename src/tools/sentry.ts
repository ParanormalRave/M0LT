export interface OsvVulnerability {
  id: string;
  summary: string;
  severity: string;
  fixedIn: string | null;
}

function extractFixedVersion(vuln: any): string | null {
  if (!vuln.affected) return null;
  
  for (const affected of vuln.affected) {
    if (affected.ranges) {
      for (const range of affected.ranges) {
        if (range.events) {
          for (const event of range.events) {
            if (event.fixed) {
              return event.fixed;
            }
          }
        }
      }
    }
  }
  return null;
}

function parseCvssScore(vector: string): number | null {
  // Parse CVSS vector string like "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H"
  // Extract base metrics and compute approximate score
  // For simplicity, use the impact metrics (C/I/A) to estimate severity
  const metrics = vector.split('/').slice(1).reduce((acc: any, part) => {
    const [key, val] = part.split(':');
    acc[key] = val;
    return acc;
  }, {});
  
  // High impact = CRITICAL/HIGH, Medium = MEDIUM, Low/NONE = LOW
  const impacts = [metrics.C, metrics.I, metrics.A].filter(Boolean);
  if (impacts.includes('H')) return 9.0;
  if (impacts.includes('L')) return 5.0;
  if (impacts.length === 0) return 0.0;
  return 5.0;
}

function extractSeverity(vuln: any): string {
  if (vuln.severity && vuln.severity.length > 0) {
    const s = vuln.severity[0];
    if (s.type === "CVSS_V3" && s.score) {
      const score = parseCvssScore(s.score);
      if (score !== null) {
        if (score >= 9.0) return "CRITICAL";
        if (score >= 7.0) return "HIGH";
        if (score >= 4.0) return "MEDIUM";
        return "LOW";
      }
    }
  }
  if (vuln.database_specific?.severity) {
    return vuln.database_specific.severity.toUpperCase();
  }
  return "UNKNOWN";
}

export async function queryOsv(
  packageName: string,
  version: string,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<OsvVulnerability[]> {
  const url = "https://api.osv.dev/v1/query";
  const body = {
    package: {
      name: packageName,
      ecosystem: "npm"
    },
    version: version
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`OSV API returned ${response.status}: ${response.statusText}`);
    }

    const data = await response.json();
    const vulns = data.vulns || [];

    return vulns.map((vuln: any) => ({
      id: vuln.id,
      summary: vuln.summary || vuln.details || "No summary available",
      severity: extractSeverity(vuln),
      fixedIn: extractFixedVersion(vuln)
    }));
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Timeout querying OSV for ${packageName}@${version} after 10 seconds`);
    }
    throw error;
  }
}