import { db, ensure } from "./core";
import { printedLayout } from "../../shared/rules";
import { finalize } from "./records";

export async function processStamp(code: string, attempt: number) {
    const c = await db.certificate.findUniqueOrThrow({
      where: { code },
      include: {
        group: {
          select: {
            owner: true,
            confirmed: true,
            preset: true,
            employee: { select: { login: true, enabled: true, policy: true } },
            layout: true,
          },
        },
      },
    });
    if (c.state !== "Draft") return;
    try {
      const b = c.group;
      ensure(
        b?.confirmed &&
          b.employee.enabled &&
          b.employee.policy.grants.includes("write"),
      );
      await finalize(
        {
          id: b.owner,
          login: b.employee.login,
          grants: b.employee.policy.grants,
          request: code,
        },
        c,
        printedLayout.parse(b.layout.placement),
        b.preset,
      );
    } catch (e) {
      if (attempt >= 3)
        await db.certificate.updateMany({
          where: { code, state: "Draft" },
          data: { error: "Stamping failed" },
        });
      throw e;
    }
}
