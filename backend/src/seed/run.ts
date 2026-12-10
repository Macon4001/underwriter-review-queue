/** CLI entry for `npm run db:seed`. */
import { sql } from "../db/client";
import { seedDemo } from "./seed";

const pct = (n: number) => `${Math.round(n * 100)}%`;

console.log("Resetting tables and seed documents…");
seedDemo()
  .then((s) => {
    const bands = Object.entries(s.bands)
      .map(([b, n]) => `${n} ${b}`)
      .join(", ");
    console.log(`Seeded ${s.applications} applications (${bands}), ${s.documents} documents, ${s.policies} policies, ${s.claims} claims.`);
    console.log(
      `Story check: policies without MFA are ${pct(s.noMfaShareOfPolicies)} of history but made ${pct(s.noMfaShareOfClaims)} of claims.`,
    );
  })
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
