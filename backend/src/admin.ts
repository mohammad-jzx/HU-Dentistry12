import { db, login, password, audit } from "./core";
import argon from "argon2";
const name = login.parse(process.argv[2]),
  recover = process.argv[3] === "recover";
if (
  !process.env.HU_PASSWORD ||
  !password.safeParse(process.env.HU_PASSWORD).success
)
  throw Error("Set HU_PASSWORD to 14–128 characters for this invocation");
const data = {
    hash: await argon.hash(process.env.HU_PASSWORD),
    secret: null,
  };
await db.$transaction(
  async (t) => {
    if (recover)
      await t.employee.update({
        where: { login: name },
        data: { ...data, version: { increment: 1 } },
      });
    else {
      if (await t.employee.count({ where: { enabled: true } }))
        throw Error("Already initialized");
      await t.employee.create({
        data: { login: name, role: "Super", ...data },
      });
    }
    await audit(
      t,
      undefined,
      recover ? "Operator recovery" : "Bootstrap",
      undefined,
      name,
    );
  },
  { isolationLevel: "Serializable" },
);
console.log("Administrator account saved.");
process.exit(0);
